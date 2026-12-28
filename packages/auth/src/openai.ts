import { createHash, randomBytes } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { issuer, verifyIdentity, type Registration, type VerifiedIdentity } from './identity'
import { AuthError } from './errors'
import { receiveCallback } from './loopback'
import { listModels, type PlanModel } from './models'

const resource = 'https://api.openai.com/v1'
const dynamicClient = 'dynamic_agent_client'

export interface Attempt {
  hostId: string
  registration?: Registration
  signal: AbortSignal
}

export type Authenticate = (attempt: Attempt) => Promise<VerifiedIdentity>

function getClient(params: URLSearchParams, saved?: Registration) {
  if (['error', 'code', 'client_id'].some((key) => params.getAll(key).length > 1)) {
    throw new AuthError('callback')
  }
  if (params.has('error')) {
    if (params.get('error') === 'invalid_client') throw new AuthError('client')
    throw new AuthError(params.get('error') === 'access_denied' ? 'denied' : 'callback')
  }
  const clientId = params.get('client_id') ?? saved?.clientId
  const code = params.get('code')
  if (
    !code ||
    !clientId ||
    !/^[A-Za-z0-9_-]{1,200}$/.test(clientId) ||
    clientId === dynamicClient ||
    (saved && clientId !== saved.clientId)
  ) {
    throw new AuthError('callback')
  }
  return { clientId, code }
}

export function createChatGPTLogin(
  openBrowser: (url: string) => Promise<void>,
  request: typeof fetch = fetch,
): Authenticate {
  return async ({ hostId, registration, signal }) => {
    const state = randomBytes(32).toString('base64url')
    const nonce = randomBytes(32).toString('base64url')
    const verifier = randomBytes(64).toString('base64url')
    const challenge = createHash('sha256').update(verifier).digest('base64url')

    const { params, redirectUri } = await receiveCallback(state, signal, async (uri) => {
      const url = new URL('/api/accounts/authorize', issuer)
      url.search = new URLSearchParams({
        client_id: registration?.clientId ?? dynamicClient,
        ...(!registration && { agent_name_hint: 'ViewPass' }),
        ext_agent_host_id: hostId,
        response_type: 'code',
        redirect_uri: uri,
        // 开源客户端动态注册使用官方完整权限集。工作台只依赖返回的有效身份。
        scope: 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct',
        resource,
        state,
        nonce,
        code_challenge_method: 'S256',
        code_challenge: challenge,
      }).toString()
      await openBrowser(url.href)
    })
    signal.throwIfAborted()
    const { clientId, code } = getClient(params, registration)

    const data = await tokenRequest(request, signal, {
      grant_type: 'authorization_code',
      client_id: clientId,
      code,
      code_verifier: verifier,
      redirect_uri: redirectUri,
      resource,
    })
    if (typeof data.id_token !== 'string') throw new AuthError('exchange')
    const identity = await verifyIdentity(
      data.id_token,
      clientId,
      { nonce, subject: registration?.subject },
      { request, signal },
    )
    return { ...identity, ...grant(data) }
  }
}

const terminalErrors = new Set([
  'invalid_grant',
  'invalid_refresh_token',
  'token_expired',
  'refresh_token_expired',
  'refresh_token_invalidated',
  'refresh_token_reused',
])

type ResponseData = Record<string, unknown>

async function tokenRequest(
  request: typeof fetch,
  signal: AbortSignal,
  body: Record<string, string>,
): Promise<ResponseData> {
  const response = await request(issuer + '/api/accounts/oauth/token', {
    method: 'POST',
    redirect: 'error',
    credentials: 'omit',
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body),
  }).catch(() => {
    throw new AuthError('network')
  })
  if (response.status >= 500 || response.status === 429) throw new AuthError('network')
  const data: ResponseData | null = await response.json().catch((error: unknown) => {
    throw new AuthError(error instanceof SyntaxError ? 'exchange' : 'network')
  })
  signal.throwIfAborted()
  if (!response.ok || !data || typeof data !== 'object' || data.error) {
    const error = typeof data?.error === 'string' ? data.error : ''
    if (error === 'invalid_client') throw new AuthError('client')
    if (body.grant_type === 'refresh_token' && terminalErrors.has(error))
      throw new AuthError('expired')
    throw new AuthError('exchange')
  }
  return data
}

function grant(data: ResponseData, previous?: VerifiedIdentity) {
  const scope = data.scope
  const planGranted =
    scope === undefined
      ? (previous?.planGranted ?? false)
      : typeof scope === 'string' && scope.split(/\s+/).includes('chatgpt.tokens.use.direct')
  const { access_token: token, expires_in: lifetime, token_type: type } = data
  const planAccess =
    planGranted &&
    typeof token === 'string' &&
    !!token &&
    (type === undefined || (typeof type === 'string' && type.toLowerCase() === 'bearer')) &&
    typeof lifetime === 'number' &&
    Number.isSafeInteger(lifetime) &&
    lifetime > 0
      ? { token, expiresAt: Date.now() + lifetime * 1000 }
      : undefined
  return {
    planGranted,
    planAccess,
    refreshToken:
      typeof data.refresh_token === 'string' && data.refresh_token ? data.refresh_token : undefined,
    refreshAfter:
      typeof data.earliest_refresh_at === 'number' ? data.earliest_refresh_at * 1000 : undefined,
  }
}

export interface IdentityProvider {
  login: Authenticate
  models(access: string, signal: AbortSignal): Promise<PlanModel[]>
  renew(
    identity: VerifiedIdentity,
    signal: AbortSignal,
    rotated: (next: VerifiedIdentity) => Promise<void>,
  ): Promise<VerifiedIdentity>
  revoke(identity: VerifiedIdentity): Promise<boolean>
}

export function chatGPTProvider(
  openBrowser: (url: string) => Promise<void>,
  request: typeof fetch = fetch,
): IdentityProvider {
  return {
    login: createChatGPTLogin(openBrowser, request),
    models: (access, signal) => listModels(request, access, signal),
    async renew(identity, signal, rotated) {
      if (!identity.refreshToken) throw new AuthError('expired')
      const data = await tokenRequest(request, signal, {
        grant_type: 'refresh_token',
        client_id: identity.clientId,
        refresh_token: identity.refreshToken,
        resource,
      })
      const nextGrant = grant(data, identity)
      if (!nextGrant.refreshToken) throw new AuthError('expired')
      // 先替换已轮换的凭据。收到新身份且完成校验之前，原身份的截止时间不变。
      const next = {
        ...identity,
        ...nextGrant,
        // 立即收回已丢失的权限。只有新身份校验通过后才可添加权限。
        planGranted: identity.planGranted && nextGrant.planGranted,
        // 如签发了新身份，公钥请求可能中断。仅在身份验签成功后启用这次的访问令牌。
        planAccess:
          identity.planGranted && data.id_token === undefined ? nextGrant.planAccess : undefined,
      }
      await rotated(next)
      signal.throwIfAborted()
      if (data.id_token === undefined) return next
      if (typeof data.id_token !== 'string') throw new AuthError('identity')
      const verified = await verifyIdentity(
        data.id_token,
        identity.clientId,
        { subject: identity.subject },
        { request, signal },
      )
      return { ...verified, ...nextGrant }
    },
    async revoke({ clientId, refreshToken }) {
      if (!refreshToken) return true
      for (let attempt = 0; attempt < 2; attempt++) {
        if (attempt) await delay(400)
        const response = await request(issuer + '/api/accounts/oauth/revoke', {
          method: 'POST',
          credentials: 'omit',
          redirect: 'error',
          signal: AbortSignal.timeout(3500),
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            token: refreshToken,
            token_type_hint: 'refresh_token',
            client_id: clientId,
          }),
        }).catch(() => undefined)
        if (response?.status === 200) return true
        if (response && response.status < 500) break
      }
      return false
    },
  }
}

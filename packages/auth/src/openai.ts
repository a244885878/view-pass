import { createHash, randomBytes } from 'node:crypto'
import { createRemoteJWKSet, customFetch, jwtVerify } from 'jose'
import { AuthError } from './errors'
import { receiveCallback } from './loopback'

const issuer = 'https://auth.openai.com'
const resource = 'https://api.openai.com/v1'
const dynamicClient = 'dynamic_agent_client'

export interface Registration {
  clientId: string
  subject: string
}

export interface VerifiedIdentity extends Registration {
  displayName: string
  expiresAt: number
}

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

    const response = await request(issuer + '/api/accounts/oauth/token', {
      method: 'POST',
      redirect: 'error',
      credentials: 'omit',
      signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: clientId,
        code,
        code_verifier: verifier,
        redirect_uri: redirectUri,
        resource,
      }),
    }).catch(() => {
      throw new AuthError('network')
    })
    if (!response.ok) throw new AuthError('exchange')
    const tokens: unknown = await response.json().catch(() => null)
    if (
      !tokens ||
      typeof tokens !== 'object' ||
      !('id_token' in tokens) ||
      typeof tokens.id_token !== 'string'
    ) {
      throw new AuthError('exchange')
    }

    signal.throwIfAborted()
    const keys = createRemoteJWKSet(new URL('/.well-known/jwks.json', issuer), {
      [customFetch]: (url, options) =>
        request(url, {
          ...options,
          credentials: 'omit',
          redirect: 'error',
          signal: AbortSignal.any([signal, options.signal]),
        }).catch(() => {
          throw new AuthError('network')
        }),
    })
    const { payload } = await jwtVerify(tokens.id_token, keys, {
      issuer,
      audience: clientId,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'iat', 'sub', 'nonce'],
    }).catch((err: unknown) => {
      if (err instanceof AuthError) throw err
      throw new AuthError('identity')
    })
    if (
      payload.nonce !== nonce ||
      typeof payload.sub !== 'string' ||
      !payload.sub ||
      !payload.exp ||
      typeof payload.iat !== 'number' ||
      payload.iat > Date.now() / 1000 + 60 ||
      (registration && payload.sub !== registration.subject) ||
      ((payload.azp !== undefined || (Array.isArray(payload.aud) && payload.aud.length > 1)) &&
        payload.azp !== clientId)
    ) {
      throw new AuthError('identity')
    }
    // v0.1.0 只保留已校验的身份，不保存或转发任何令牌。
    return {
      clientId,
      subject: payload.sub,
      displayName:
        typeof payload.name === 'string' && payload.name.trim()
          ? payload.name.trim().slice(0, 100)
          : 'ChatGPT 用户',
      expiresAt: payload.exp * 1000,
    }
  }
}

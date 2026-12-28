import { createHash } from 'node:crypto'
import { createRemoteJWKSet, customFetch, exportJWK, importJWK, jwtVerify, type JWK } from 'jose'
import { AuthError } from './errors'

export const issuer = 'https://auth.openai.com'

export interface Registration {
  subject: string
  clientId: string
}

export function partition({ subject, clientId }: Registration) {
  return createHash('sha256')
    .update(JSON.stringify([issuer, subject, clientId]))
    .digest('hex')
}

// 只有经过校验的 ID 令牌才可写入。验签公钥随同令牌一起由系统加密保护，支持离线恢复。
export interface Credentials extends Registration {
  idToken: string
  key: JWK
  verifiedAt: number
  refreshToken?: string
  refreshAfter?: number
  planGranted: boolean
}

export interface VerifiedIdentity extends Credentials {
  // 仅在主进程内存中用于当前套餐请求，不属于可持久化的 Credentials。
  planAccess?: { token: string; expiresAt: number }
  displayName: string
  expiresAt: number
}

export function isRegistration(value: unknown): value is Registration {
  return (
    !!value &&
    typeof value === 'object' &&
    'subject' in value &&
    typeof value.subject === 'string' &&
    value.subject.length > 0 &&
    'clientId' in value &&
    typeof value.clientId === 'string' &&
    /^[A-Za-z0-9_-]{1,200}$/.test(value.clientId) &&
    value.clientId !== 'dynamic_agent_client'
  )
}

export function isCredentials(value: unknown): value is Credentials {
  if (!isRegistration(value)) return false
  const v = value as Partial<Credentials>
  return (
    typeof v.idToken === 'string' &&
    !!v.idToken &&
    v.key?.kty === 'RSA' &&
    !v.key.d &&
    typeof v.verifiedAt === 'number' &&
    Number.isFinite(v.verifiedAt) &&
    (v.refreshToken === undefined || typeof v.refreshToken === 'string') &&
    (v.refreshAfter === undefined || Number.isFinite(v.refreshAfter)) &&
    typeof v.planGranted === 'boolean'
  )
}

export async function verifyIdentity(
  token: string,
  clientId: string,
  expected: { subject?: string; nonce?: string },
  source: { request: typeof fetch; signal: AbortSignal } | { key: JWK; verifiedAt: number },
) {
  try {
    const local = 'key' in source
    const verifiedAt = local ? source.verifiedAt : Date.now()
    if (verifiedAt > Date.now() + 60_000) throw new AuthError('identity')
    const keys = local
      ? await importJWK(source.key, 'RS256')
      : createRemoteJWKSet(new URL('/.well-known/jwks.json', issuer), {
          [customFetch]: async (url, options) => {
            try {
              const response = await source.request(url, {
                ...options,
                credentials: 'omit',
                redirect: 'error',
                signal: AbortSignal.any([source.signal, options.signal]),
              })
              if (response.status === 429 || response.status >= 500) throw new AuthError('network')
              // 先读完响应体，区分传输中断与已收到的无效公钥。
              return response.status === 200 ? new Response(await response.arrayBuffer()) : response
            } catch {
              throw new AuthError('network')
            }
          },
        })
    // 离线先确认原签发身份。是否还能访问工作台由会话层按当前时间再次判断。
    const { payload, key } = await jwtVerify(token, keys, {
      issuer,
      audience: clientId,
      algorithms: ['RS256'],
      requiredClaims: ['sub', 'iat', 'exp'],
      currentDate: new Date(verifiedAt),
    })
    if (
      (expected.nonce !== undefined && payload.nonce !== expected.nonce) ||
      typeof payload.sub !== 'string' ||
      !payload.sub ||
      !payload.exp ||
      typeof payload.iat !== 'number' ||
      payload.iat > verifiedAt / 1000 + 60 ||
      (expected.subject !== undefined && payload.sub !== expected.subject) ||
      ((payload.azp !== undefined || (Array.isArray(payload.aud) && payload.aud.length > 1)) &&
        payload.azp !== clientId)
    )
      throw new AuthError('identity')
    return {
      clientId,
      subject: payload.sub,
      verifiedAt,
      idToken: token,
      key: local ? source.key : await exportJWK(key!),
      displayName:
        typeof payload.name === 'string' && payload.name.trim()
          ? payload.name.trim().slice(0, 100)
          : 'ChatGPT 用户',
      expiresAt: payload.exp * 1000,
    }
  } catch (error) {
    if (error instanceof AuthError) throw error
    throw new AuthError('identity')
  }
}

export async function restoreIdentity(credentials: Credentials): Promise<VerifiedIdentity> {
  if (!isCredentials(credentials)) throw new AuthError('identity')
  return {
    ...credentials,
    planAccess: undefined,
    ...(await verifyIdentity(credentials.idToken, credentials.clientId, credentials, credentials)),
  }
}

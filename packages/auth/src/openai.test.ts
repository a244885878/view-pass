import { createHash, randomUUID } from 'node:crypto'
import { exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose'
import { describe, expect, it, vi } from 'vitest'
import { createChatGPTLogin, type Registration } from './openai'

const hostId = 'urn:uuid:' + randomUUID()
const saved = { clientId: 'oaiapp_test', subject: 'user-test' }
const issuer = 'https://auth.openai.com'
const { privateKey, publicKey } = await generateKeyPair('RS256')
const jwk = await exportJWK(publicKey)

interface Options {
  claims?: JWTPayload
  registration?: Registration
  callback?: string
  exchangeFailure?: boolean
  otherSigner?: boolean
}

// 使用本机真实 HTTP 回环，只替换系统浏览器和出站 HTTPS 传输。
async function begin(options: Options = {}) {
  const browser = Promise.withResolvers<URL>()
  const controller = new AbortController()
  const transport = vi.fn<typeof fetch>(async (url) => {
    if (String(url) === issuer + '/.well-known/jwks.json') return Response.json({ keys: [jwk] })
    if (String(url) !== issuer + '/api/accounts/oauth/token') throw new Error('Unexpected URL')
    if (options.exchangeFailure) return new Response('', { status: 400 })
    const now = Math.floor(Date.now() / 1000)
    const key = options.otherSigner ? (await generateKeyPair('RS256')).privateKey : privateKey
    const token = await new SignJWT({
      iss: issuer,
      aud: saved.clientId,
      sub: saved.subject,
      name: '测试账号',
      iat: now,
      exp: now + 300,
      nonce: (await browser.promise).searchParams.get('nonce'),
      ...options.claims,
    })
      .setProtectedHeader({ alg: 'RS256' })
      .sign(key)
    return Response.json({
      id_token: token,
      access_token: 'never-expose',
      scope: 'openid profile email',
    })
  })
  const signIn = createChatGPTLogin(async (url) => {
    browser.resolve(new URL(url))
  }, transport)
  const result = signIn({ signal: controller.signal, hostId, registration: options.registration })
  // 如果监听器启动失败，立即让测试失败。
  const auth = await Promise.race([
    browser.promise,
    result.then(() => {
      throw new Error('缺少浏览器授权')
    }),
  ])
  const callback = new URL(auth.searchParams.get('redirect_uri')!)
  callback.search = options.callback ?? 'code=one-use&client_id=' + saved.clientId
  callback.searchParams.set('state', auth.searchParams.get('state')!)
  return { auth, callback, result, transport, controller }
}

describe('ChatGPT 桌面登录', () => {
  it('首次注册使用一次性 PKCE 和回调签发的客户端，校验令牌且不外泄凭据', async () => {
    const { auth, callback, result, transport } = await begin()
    expect(auth.origin + auth.pathname).toBe(issuer + '/api/accounts/authorize')
    expect(Object.fromEntries(auth.searchParams)).toMatchObject({
      scope: 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct',
      response_type: 'code',
      client_id: 'dynamic_agent_client',
      agent_name_hint: 'ViewPass',
      ext_agent_host_id: hostId,
      code_challenge_method: 'S256',
    })
    expect(auth.searchParams.get('state')).not.toEqual(auth.searchParams.get('nonce'))
    expect(callback.origin).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
    expect(callback.pathname).toBe('/auth/callback')
    const response = await fetch(callback)
    expect(response.status).toBe(200)
    expect(await response.text()).not.toContain('one-use')
    expect(await result).toEqual({
      ...saved,
      displayName: '测试账号',
      expiresAt: expect.any(Number),
    })
    const [url, init] = transport.mock.calls[0]!
    expect(url).toBe(issuer + '/api/accounts/oauth/token')
    expect(init?.method).toBe('POST')
    const body = init!.body as URLSearchParams
    expect(Object.fromEntries(body)).toEqual({
      client_id: saved.clientId,
      code: 'one-use',
      grant_type: 'authorization_code',
      resource: 'https://api.openai.com/v1',
      redirect_uri: auth.searchParams.get('redirect_uri'),
      code_verifier: expect.any(String),
    })
    expect(createHash('sha256').update(body.get('code_verifier')!).digest('base64url')).toBe(
      auth.searchParams.get('code_challenge'),
    )
    await expect(fetch(callback)).rejects.toThrow()
    expect(transport).toHaveBeenCalledTimes(2)
  })

  it('已有注册沿用原客户端，返回时可以省略 client_id', async () => {
    const { auth, callback, result } = await begin({ registration: saved, callback: 'code=again' })
    expect(auth.searchParams.get('client_id')).toBe(saved.clientId)
    expect(auth.searchParams.has('agent_name_hint')).toBe(false)
    await fetch(callback)
    await expect(result).resolves.toMatchObject(saved)
  })

  it('无关路径和错配 state 不消费本轮登录，取消后端口关闭', async () => {
    const { controller, result, transport, callback } = await begin()
    expect((await fetch(new URL('/wrong', callback))).status).toBe(404)
    expect((await fetch(callback + '&state=duplicate')).status).toBe(400)
    const done = expect(result).rejects.toMatchObject({ name: 'AbortError' })
    controller.abort()
    await done
    await expect(fetch(callback)).rejects.toThrow()
    expect(transport).not.toHaveBeenCalled()
  })

  it.each([
    ['error=invalid_client', 'client', undefined],
    ['error=access_denied&code=ignored', 'denied', undefined],
    ['code=one-use', 'callback', undefined],
    ['code=a&code=b&client_id=x', 'callback', undefined],
    ['code=a&client_id=dynamic_agent_client', 'callback', undefined],
    ['code=a&client_id=unrelated', 'callback', saved],
  ] as const)('拒绝错误回调 %s，不交换令牌', async (query, issue, registration) => {
    const { result, callback, transport } = await begin({ callback: query, registration })
    const done = expect(result).rejects.toMatchObject({ issue })
    await fetch(callback)
    await done
    expect(transport).not.toHaveBeenCalled()
  })

  it.each([
    { claims: { iss: 'https://example.com' } },
    { claims: { aud: 'wrong' } },
    { claims: { exp: 1 } },
    { claims: { nonce: 'old' } },
    { claims: { sub: '' } },
    { claims: { sub: 'other' }, registration: saved },
    { otherSigner: true },
    { claims: { aud: [saved.clientId, 'other'] } },
  ])('拒绝无效身份 %j', async (options) => {
    const { callback, result } = await begin(options)
    const done = expect(result).rejects.toMatchObject({ issue: 'identity' })
    await fetch(callback)
    await done
  })

  it('换码失败不重试、不进入验签', async () => {
    const { result, callback, transport } = await begin({ exchangeFailure: true })
    const done = expect(result).rejects.toMatchObject({ issue: 'exchange' })
    await fetch(callback)
    await done
    expect(transport).toHaveBeenCalledTimes(1)
  })

  it('系统浏览器无法打开时退出等待', async () => {
    const signIn = createChatGPTLogin(async () => {
      throw new Error('unavailable')
    })
    await expect(signIn({ hostId, signal: new AbortController().signal })).rejects.toMatchObject({
      issue: 'browser',
    })
  })
})

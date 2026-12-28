import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { _electron as electron, expect, test } from '@playwright/test'

const desktop = resolve('apps/desktop')
const executablePath: string = createRequire(join(desktop, 'package.json'))('electron')

test('登录窗口隔离、功能预览、取消重试和拒绝授权', async () => {
  const testInfo = test.info()
  const app = await electron.launch({
    executablePath,
    args: [desktop, '--user-data-dir=' + testInfo.outputPath('profile')],
  })
  try {
    const win = await app.firstWindow()
    const button = win.getByRole('button', { name: '使用 ChatGPT 登录' })
    await expect(button).toBeVisible()
    await expect(win).toHaveTitle('ViewPass · 登录')
    await expect(win.getByText('还没有本地项目')).toHaveCount(0)
    expect(
      await win.evaluate(() => ({
        node: 'require' in window || 'process' in window,
        bridge: Object.keys(Reflect.get(window, 'viewPass')).sort(),
      })),
    ).toEqual({ node: false, bridge: ['cancel', 'getState', 'onChange', 'signIn', 'signOut'] })
    await win.evaluate(() => document.fonts.ready)
    await win.getByText('登录会消耗 ChatGPT 额度吗？').click()
    await expect(win.getByText(/不会发起 AI 分析/)).toBeVisible()
    await win.getByRole('button', { name: '在画面上标出问题' }).click()
    const transitions = await win
      .locator('.story')
      .evaluate((el) =>
        el
          .getAnimations({ subtree: true })
          .map((a) => (a.effect as KeyframeEffect).target?.className),
      )
    expect(transitions).toEqual(expect.arrayContaining(['stage story1', 'pitch', 'indicator']))
    await expect(win.getByRole('heading', { name: '在画面上标出问题' })).toBeVisible()
    await win.getByRole('button', { name: '修好以后，回到原处看' }).click()
    await expect(win.getByText('修改后')).toBeVisible()
    await win.keyboard.press('ArrowRight')
    await expect(win.getByRole('button', { name: '一键切换页面状态' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    // 只在测试进程拦截浏览器跳转，不向真实账号发起请求。
    await app.evaluate(({ shell }) => {
      shell.openExternal = async (url) => {
        Reflect.set(globalThis, 'testURL', url)
      }
    })
    const authURL = () =>
      app.evaluate(() => Reflect.get(globalThis, 'testURL') as string | undefined)
    await button.click()
    await win.getByRole('button', { name: '前往浏览器' }).click()
    await expect(win.getByText('等待 ChatGPT 授权')).toBeVisible()
    await expect.poll(authURL).toBeTruthy()
    const first = await authURL()
    expect(new URL(first!).searchParams.get('scope')).toBe(
      'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct',
    )
    await win.getByRole('button', { name: '取消登录' }).click()
    await expect(win.getByText(/已取消登录/)).toBeVisible()
    await button.click()
    await win.getByRole('button', { name: '前往浏览器' }).click()
    await expect.poll(authURL).not.toEqual(first)
    const auth = new URL((await authURL())!)
    expect(auth.origin).toBe('https://auth.openai.com')
    expect(auth.searchParams.get('scope')).toBe(
      'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct',
    )
    const callback = new URL(auth.searchParams.get('redirect_uri')!)
    expect(callback.hostname).toBe('127.0.0.1')
    callback.searchParams.set('error', 'access_denied')
    callback.searchParams.set('state', new URL(first!).searchParams.get('state')!)
    expect((await fetch(callback)).status).toBe(400)
    await expect(win.getByText('等待 ChatGPT 授权')).toBeVisible()
    callback.searchParams.set('state', auth.searchParams.get('state')!)
    expect((await fetch(callback)).status).toBe(200)
    await expect(win.getByText(/你已拒绝授权/)).toBeVisible()
    await expect(button).toBeVisible()
    await expect(win).toHaveTitle('ViewPass · 登录')
    await expect(win.getByText('还没有本地项目')).toHaveCount(0)
  } finally {
    await app.close()
  }
})

test('合成签发方完成身份验证、退出，并复用已签发的注册关系', async () => {
  const app = await electron.launch({
    executablePath,
    args: [desktop, '--user-data-dir=' + test.info().outputPath('profile')],
  })
  try {
    const win = await app.firstWindow()
    const button = win.getByRole('button', { name: '使用 ChatGPT 登录' })
    const { privateKey, publicKey } = await generateKeyPair('RS256')
    const key = await exportJWK(publicKey)
    const clientId = 'oaiapp_test'
    await app.evaluate(({ shell, safeStorage }) => {
      // 每个进程使用独立临时目录，不触碰用户的钥匙串和真实 OAuth 服务。
      let saved = ''
      safeStorage.isAsyncEncryptionAvailable = async () => true
      safeStorage.encryptStringAsync = async (value) => {
        saved = value
        return Buffer.from('test-registration')
      }
      safeStorage.decryptStringAsync = async () => ({ result: saved, shouldReEncrypt: false })
      shell.openExternal = async (url) => {
        Reflect.set(globalThis, 'testURL', url)
      }
    })

    for (const returning of [false, true]) {
      await button.click()
      await win.getByRole('button', { name: '前往浏览器' }).click()
      const readURL = () =>
        app.evaluate(() => Reflect.get(globalThis, 'testURL') as string | undefined)
      await expect.poll(readURL).toBeTruthy()
      const auth = new URL((await readURL())!).searchParams
      expect(auth.get('client_id')).toBe(returning ? clientId : 'dynamic_agent_client')
      const idToken = await new SignJWT({ nonce: auth.get('nonce'), name: '合成账号' })
        .setProtectedHeader({ alg: 'RS256' })
        .setIssuer('https://auth.openai.com')
        .setSubject('synthetic')
        .setAudience(clientId)
        .setIssuedAt()
        .setExpirationTime('2m')
        .sign(privateKey)
      await app.evaluate(
        ({ net }, { key, idToken }) => {
          Reflect.deleteProperty(globalThis, 'testURL')
          net.fetch = async (url) => {
            switch (String(url)) {
              case 'https://auth.openai.com/api/accounts/oauth/token':
                return Response.json({ id_token: idToken, scope: 'openid profile email' })
              case 'https://auth.openai.com/.well-known/jwks.json':
                return Response.json({ keys: [key] })
              default:
                throw new Error('不允许其他网络请求')
            }
          }
        },
        { key, idToken },
      )
      const callback = new URL(auth.get('redirect_uri')!)
      callback.searchParams.set('state', auth.get('state')!)
      callback.searchParams.set('code', 'synthetic')
      if (!returning) callback.searchParams.set('client_id', clientId)
      expect((await fetch(callback)).status).toBe(200)
      await expect(win.getByText('还没有本地项目')).toBeVisible()
      await expect(win).toHaveTitle('ViewPass · 工作台')
      await win.reload()
      await expect(win.getByText('还没有本地项目')).toBeVisible()
      await expect(win.getByText('合成账号')).toBeVisible()
      await win.getByRole('button', { name: '退出登录' }).click()
      await win.getByRole('dialog').getByRole('button', { name: '退出登录' }).click()
      await expect(button).toBeVisible()
      await expect(win).toHaveTitle('ViewPass · 登录')
      await expect(win.getByText('合成账号')).toHaveCount(0)
      await expect(win.getByText('使用其他账号或工作区')).toBeVisible()
    }
  } finally {
    await app.close()
  }
})

import {
  existsSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  mkdirSync,
  renameSync,
  rmdirSync,
} from 'node:fs'
import type { ElectronApplication, Page } from '@playwright/test'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { _electron as electron, expect, test } from '@playwright/test'

const desktop = resolve('apps/desktop')
const executablePath: string = createRequire(join(desktop, 'package.json'))('electron')

function launchBackground(profile: string) {
  return electron.launch({
    executablePath,
    args: [desktop, '--user-data-dir=' + profile],
    env: { ...process.env, VIEWPASS_TEST_BACKGROUND: '1' },
  })
}

async function expectBackground(app: ElectronApplication) {
  expect(
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().map((win) => ({
        visible: win.isVisible(),
        focused: win.isFocused(),
        focusable: win.isFocusable(),
      })),
    ),
  ).toEqual([{ visible: false, focused: false, focusable: false }])
}

test('登录窗口隔离、功能预览、取消重试和拒绝授权', async () => {
  const app = await launchBackground(test.info().outputPath('profile'))
  try {
    const win = await app.firstWindow()
    const button = win.getByRole('button', { name: '使用 ChatGPT 登录' })
    await expect(button).toBeVisible()
    await expectBackground(app)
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

async function authorize(
  app: ElectronApplication,
  win: Page,
  name: string,
  returning: boolean,
  plan: boolean,
  create = false,
  renewable = false,
) {
  const { privateKey, publicKey } = await generateKeyPair('RS256')
  const key = await exportJWK(publicKey)
  const clientId = 'oaiapp_' + name
  await app.evaluate(({ shell }) => {
    shell.openExternal = async (url) => {
      Reflect.set(globalThis, 'testURL', url)
    }
  })
  await win
    .getByRole('button', { name: create ? '使用其他账号或工作区' : '使用 ChatGPT 登录' })
    .click()
  await win.getByRole('button', { name: '前往浏览器' }).click()
  const readURL = () => app.evaluate(() => Reflect.get(globalThis, 'testURL') as string | undefined)
  await expect.poll(readURL).toBeTruthy()
  const auth = new URL((await readURL())!).searchParams
  expect(auth.get('client_id')).toBe(returning ? clientId : 'dynamic_agent_client')
  const idToken = await new SignJWT({
    nonce: auth.get('nonce'),
    name: '合成账号' + name,
    email: 'same@example.test',
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'demo' })
    .setIssuer('https://auth.openai.com')
    .setSubject('synthetic')
    .setAudience(clientId)
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(privateKey)
  await app.evaluate(
    ({ net }, { key, idToken, plan, renewable }) => {
      Reflect.deleteProperty(globalThis, 'testURL')
      net.fetch = async (url) => {
        switch (String(url)) {
          case 'https://auth.openai.com/api/accounts/oauth/token':
            return Response.json({
              id_token: idToken,
              refresh_token: renewable ? 'offline-test' : undefined,
              scope: 'openid profile email' + (plan ? ' chatgpt.tokens.use.direct' : ''),
            })
          case 'https://auth.openai.com/.well-known/jwks.json':
            return Response.json({ keys: [{ ...key, kid: 'demo' }] })
          default:
            throw new Error('不允许其他网络请求')
        }
      }
    },
    { key, idToken, plan, renewable },
  )
  const callback = new URL(auth.get('redirect_uri')!)
  callback.searchParams.set('state', auth.get('state')!)
  callback.searchParams.set('code', 'synthetic')
  if (!returning) callback.searchParams.set('client_id', clientId)
  expect((await fetch(callback)).status).toBe(200)
  await expect(win.getByText('还没有本地项目')).toBeVisible()
  await expect(win.getByText('合成账号' + name)).toBeVisible()
  await expect(win.getByText(plan ? '套餐已授权' : '未授权套餐', { exact: true })).toBeVisible()
  await expect(win).toHaveTitle('ViewPass · 工作台')
  await expectBackground(app)
}

async function logout(win: Page) {
  await win.getByRole('button', { name: '退出登录' }).click()
  await win.getByRole('dialog').getByRole('button', { name: '退出登录' }).click()
  await expect(win.getByRole('button', { name: '使用 ChatGPT 登录' })).toBeVisible()
  await expect(win.getByText(/合成账号/)).toHaveCount(0)
  await expect(win).toHaveTitle('ViewPass · 登录')
}

test('T52 断网唤醒时只在身份有效期内保留工作台，过期续期失败后锁定', async () => {
  const app = await launchBackground(test.info().outputPath('profile'))
  try {
    const win = await app.firstWindow()
    await authorize(app, win, 'Offline', false, false, false, true)
    await app.evaluate(({ net, powerMonitor }) => {
      net.fetch = async () => {
        throw new TypeError('offline')
      }
      const now = Date.now()
      Date.now = () => now + 550_000
      powerMonitor.emit('resume')
    })
    await expect(win.getByText('合成账号Offline')).toBeVisible()
    await app.evaluate(({ powerMonitor }) => {
      const now = Date.now()
      Date.now = () => now + 60_000
      powerMonitor.emit('resume')
    })
    await expect(win.getByText(/无法连接到 OpenAI/)).toBeVisible()
    await expect(win.getByText('合成账号Offline')).toHaveCount(0)
    await expect(win).toHaveTitle('ViewPass · 登录')
    await expectBackground(app)
  } finally {
    await app.close()
  }
})

test('T37、T49–51 升级、真实加密、跨进程恢复、退出和同名多工作区隔离', async () => {
  test.setTimeout(60000)
  const profile = test.info().outputPath('profile')
  const authDir = join(profile, 'auth')
  const accounts = join(authDir, 'accounts')
  const launch = () => launchBackground(profile)
  let app = await launch()
  try {
    await app.firstWindow()
    const legacy = await app.evaluate(async ({ safeStorage }) =>
      (
        await safeStorage.encryptStringAsync(
          JSON.stringify({ subject: 'synthetic', clientId: 'oaiapp_A' }),
        )
      ).toString('base64'),
    )
    mkdirSync(authDir, { recursive: true })
    writeFileSync(join(authDir, 'registration.bin'), Buffer.from(legacy, 'base64'))
    await app.close()
    app = await launch()
    let win = await app.firstWindow()
    await expect(win.getByRole('button', { name: '使用其他账号或工作区' })).toBeVisible()
    await authorize(app, win, 'A', true, false)
    const [a] = readdirSync(accounts)
    const sessionA = join(accounts, a!, 'session.bin')
    expect(readFileSync(sessionA).toString()).not.toMatch(/synthetic|oaiapp_A|idToken/)
    await win.reload()
    await expect(win.getByText('还没有本地项目')).toBeVisible()
    await app.close()
    app = await launch()
    win = await app.firstWindow()
    await expect(win.getByText('合成账号A')).toBeVisible()
    await win.getByRole('button', { name: 'ChatGPT 账号与授权' }).click()
    await expect(win.getByText('未授权使用套餐')).toBeVisible()
    await win.keyboard.press('Escape')
    await logout(win)
    expect(existsSync(sessionA)).toBe(false)
    await app.close()
    app = await launch()
    win = await app.firstWindow()
    await expect(win.getByRole('button', { name: '使用 ChatGPT 登录' })).toBeVisible()
    await authorize(app, win, 'B', false, true, true)
    expect(readdirSync(accounts)).toHaveLength(2)
    expect(existsSync(sessionA)).toBe(false)
    await expect(win.getByText('合成账号A')).toHaveCount(0)
    await logout(win)
    const picker = win.getByRole('combobox', { name: '选择本机账号' })
    await picker.click()
    await win.getByRole('option', { name: '本机账号 1', exact: true }).click()
    await expect(win.locator('.accountSelect')).toHaveText('本机账号 1')
    await authorize(app, win, 'A', true, false)
    expect(existsSync(sessionA)).toBe(true)
    await expect(win.getByText('合成账号B')).toHaveCount(0)
    // 让测试目录中的会话文件暂时无法删除或截断，再模拟旧文件重现。
    const held = sessionA + '.held'
    renameSync(sessionA, held)
    mkdirSync(sessionA)
    await logout(win)
    await expect(win.getByText(/本机凭据可能未清除/)).toBeVisible()
    expect(existsSync(join(authDir, 'resume'))).toBe(false)
    await app.close()
    rmdirSync(sessionA)
    renameSync(held, sessionA)
    app = await launch()
    win = await app.firstWindow()
    await expect(win.getByRole('button', { name: '使用 ChatGPT 登录' })).toBeVisible()
    await expect(win.getByText('合成账号A')).toHaveCount(0)
  } finally {
    await app.close()
  }
})

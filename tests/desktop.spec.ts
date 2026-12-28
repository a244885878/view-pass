import {
  copyFileSync,
  existsSync,
  realpathSync,
  symlinkSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  mkdirSync,
  renameSync,
  rmdirSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { desktopExecutable } from '../apps/desktop/runtime'
import { expect, test } from '@playwright/test'
import { launchBackground, expectBackground, authorize, logout } from './support'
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
    ).toEqual({
      node: false,
      bridge: [
        'cancel',
        'getState',
        'onChange',
        'onMenu',
        'onPreview',
        'signIn',
        'signOut',
        'workspace',
      ],
    })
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
    await expect(win.locator('.loginForm .ant-skeleton')).toBeVisible()
    await expect(win.locator('.loginForm .ant-spin')).toHaveCount(0)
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

test('macOS 启动后清理旧运行时，包含实际的 ASAR 文件', async () => {
  test.skip(process.platform !== 'darwin', '只有 macOS 使用本地应用包缓存')
  const copy = test.info().outputPath('desktop')
  mkdirSync(join(copy, 'out'), { recursive: true })
  const root = realpathSync(copy)
  copyFileSync('apps/desktop/package.json', join(root, 'package.json'))
  for (const name of ['resources', 'out/main', 'out/preload', 'out/renderer'])
    symlinkSync(resolve('apps/desktop', name), join(root, name))

  // 在独立测试目录改名模拟升级，不能改动用户实际运行的应用包。
  const executable = desktopExecutable(root)
  const cache = join(root, 'out', 'runtime')
  const previous = join(cache, '0.0.1-arm64')
  renameSync(join(cache, readdirSync(cache)[0]!), previous)
  expect(existsSync(join(previous, 'ViewPass.app/Contents/Resources/default_app.asar'))).toBe(true)

  const app = await launchBackground(test.info().outputPath('profile'), root)
  try {
    await expect(await app.firstWindow()).toHaveTitle('ViewPass · 登录')
    await expect.poll(() => existsSync(previous)).toBe(false)
    expect(existsSync(executable)).toBe(true)
    await expectBackground(app)
  } finally {
    await app.close()
  }
})

test('原生菜单仅保留中文常用操作，设置和刷新随工作台状态启用', async () => {
  const app = await launchBackground(test.info().outputPath('menu'))
  try {
    const win = await app.firstWindow()
    await expect(win.getByRole('button', { name: '使用 ChatGPT 登录' })).toBeVisible()
    const items = () =>
      app.evaluate(({ Menu }) => {
        const menu = Menu.getApplicationMenu()!
        return {
          settings: menu.getMenuItemById('settings')?.enabled,
          refresh: menu.getMenuItemById('refreshPreview')?.enabled,
        }
      })
    const invoke = (action: string) =>
      app.evaluate(({ Menu, BrowserWindow }, id) => {
        const item = Menu.getApplicationMenu()!.getMenuItemById(id)!
        if (!item.enabled) throw Error('菜单尚未启用')
        item.click(undefined, BrowserWindow.getAllWindows()[0], undefined)
      }, action)
    const native = await app.evaluate(({ app, Menu }) => {
      const menu = Menu.getApplicationMenu()!
      return {
        name: app.name,
        titles: menu.items.map((item) => item.label),
        labels: menu.items.flatMap((item) =>
          item.submenu!.items.map((sub) => sub.label).filter(Boolean),
        ),
        keys: [
          menu.getMenuItemById('settings')?.accelerator,
          menu.getMenuItemById('refreshPreview')?.accelerator,
        ],
      }
    })
    expect(native.name).toBe('ViewPass')
    expect(native.titles).toEqual(['ViewPass', '编辑', '显示', '窗口'])
    expect(native.labels).toEqual(
      expect.arrayContaining([
        '关于 ViewPass',
        '设置…',
        '退出 ViewPass',
        '复制',
        '粘贴',
        '刷新预览',
        '切换全屏',
        '最小化',
        '关闭窗口',
      ]),
    )
    expect(native.labels.every((label) => /[\u4e00-\u9fff]/.test(label))).toBe(true)
    expect(native.keys).toEqual(['CmdOrCtrl+,', 'CmdOrCtrl+R'])
    expect(await items()).toEqual({ settings: false, refresh: false })
    await authorize(app, win, 'Menu', false, false)
    await expect.poll(items).toEqual({ settings: true, refresh: false })
    await win.getByRole('button', { name: '体验示例项目' }).click()
    await expect.poll(items).toEqual({ settings: true, refresh: true })
    await invoke('settings')
    await expect(win.getByRole('dialog')).toBeVisible()
    await expect.poll(items).toEqual({ settings: false, refresh: false })
    await expect(win.locator('.viewport img')).toBeVisible()
    await win.keyboard.press('Escape')
    await expect.poll(items).toEqual({ settings: true, refresh: true })
    const previewId = () =>
      app.evaluate(
        ({ webContents }) =>
          webContents.getAllWebContents().find((web) => web.getURL().startsWith('viewpass-site:'))
            ?.id,
      )
    const before = await previewId()
    await win.evaluate(() => Reflect.set(window, 'menuTest', '工作台未重载'))
    await invoke('refreshPreview')
    await expect
      .poll(async () => {
        const next = await previewId()
        return !!next && next !== before
      })
      .toBe(true)
    await expect(win.getByRole('button', { name: '通过并下一项' })).toBeEnabled()
    expect(await win.evaluate(() => Reflect.get(window, 'menuTest'))).toBe('工作台未重载')
    await logout(win)
    await expect.poll(items).toEqual({ settings: false, refresh: false })
    await expectBackground(app)
  } finally {
    await app.close()
  }
})

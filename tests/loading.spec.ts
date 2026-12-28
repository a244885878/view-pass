import { expect, test } from '@playwright/test'
import { authorize, expectBackground, launchBackground, screenshot } from './support'

test('慢加载时显示对应的 Ant Design 骨架，保留静态内容、错误和恢复入口', async () => {
  const app = await launchBackground(test.info().outputPath('profile'))
  try {
    const owner = await app.firstWindow()
    await authorize(app, owner, 'Loading', false, false)
    const fixture = await owner.evaluate(async () => {
      const api = Reflect.get(window, 'viewPass')
      const session = await api.getState()
      const project = (await api.workspace(session.sessionId, 'example', {})).value
      const review = (
        await api.workspace(session.sessionId, 'openReview', {
          projectId: project.id,
          versionId: project.versions[0].id,
        })
      ).value
      return { session, project, review }
    })
    // 只在无预加载接口的隐藏窗口控制响应顺序，不给产品代码加人为延时。
    const created = app.waitForEvent('window')
    const testId = await app.evaluate(({ BrowserWindow }) => {
      const testWindow = new BrowserWindow({
        show: false,
        focusable: false,
        skipTaskbar: true,
        width: 1320,
        height: 860,
        webPreferences: { backgroundThrottling: false, sandbox: true },
      })
      void testWindow.loadURL('about:blank')
      return testWindow.id
    })
    const win = await created
    await win.addInitScript(({ session, project, review }) => {
      const gates = new Map<string, () => void>()
      const wait = (key: string) => new Promise<void>((resolve) => gates.set(key, resolve))
      Reflect.set(window, 'pending', (key: string) => gates.has(key))
      Reflect.set(window, 'release', (key: string) => {
        gates.get(key)?.()
        gates.delete(key)
      })
      const noop = () => () => {}
      let first = true
      Reflect.set(window, 'viewPass', {
        onChange: noop,
        onMenu: noop,
        onPreview: noop,
        getState: async () => {
          await wait('session')
          return session
        },
        workspace: async (_id: string, action: string) => {
          if (action === 'list' && first) {
            first = false
            await wait(action)
          }
          if (action === 'progress' || action === 'example') await wait(action)
          if (action === 'preferences') {
            await wait(action)
            return {
              ok: true,
              value: {
                revision: 1,
                resumeReview: true,
                chatgptHistory: false,
                codexThreads: false,
              },
            }
          }
          if (action === 'choose')
            return {
              ok: true,
              value: {
                ticket: 'temp',
                name: '课程',
                root: '/demo',
                selected: '.',
                head: project.versions[0].sha,
                branches: [],
                tags: [],
                commits: [],
                changes: null,
              },
            }
          if (action === 'inspect' || action === 'preview') {
            await wait(action)
            return { ok: false, message: '本机读取失败' }
          }
          return {
            ok: true,
            value: action === 'example' ? project : action === 'openReview' ? review : [],
          }
        },
      })
    }, fixture)
    await win.goto(owner.url())
    const release = async (key: string) => {
      await expect
        .poll(() => win.evaluate((key) => Reflect.get(window, 'pending')(key), key), {
          message: '等待模拟请求 ' + key,
        })
        .toBe(true)
      await win.evaluate((key) => Reflect.get(window, 'release')(key), key)
    }
    const resize = async (width: number, height: number) => {
      await app.evaluate(
        ({ BrowserWindow }, { testId, width, height }) =>
          BrowserWindow.fromId(testId)!.setSize(width, height),
        { testId, width, height },
      )
      await expect.poll(() => win.evaluate(() => window.innerWidth)).toBe(width)
    }
    const loading = async (selector: string, name: string) => {
      const area = win.locator(selector)
      await expect(area.locator('.ant-skeleton').first()).toBeVisible({ timeout: 2000 })
      await expect(area.locator('.ant-spin')).toHaveCount(0)
      await screenshot(win, 'loading-' + name)
    }
    await loading('.loginForm', 'session')
    await release('session')
    await loading('.library', 'library')
    await win.emulateMedia({ reducedMotion: 'reduce' })
    await expect(win.locator('.library .ant-skeleton-active')).toHaveCount(0)
    await resize(490, 590)
    await loading('.library', 'library-compact')
    expect(
      await win.locator('.libraryBody').evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true)
    await resize(1320, 860)
    await win.emulateMedia({ reducedMotion: 'no-preference' })
    await expect(win.locator('.library .ant-skeleton-active').first()).toBeVisible()
    await release('list')
    await expect
      .poll(() => win.evaluate(() => Reflect.get(window, 'pending')('progress')))
      .toBe(true)
    await expect(win.locator('.library .ant-skeleton').first()).toBeVisible()
    await expect(win.getByText('还没有本地项目')).toHaveCount(0)
    await release('progress')
    const add = win.getByRole('button', { name: '添加本地项目' })
    await expect(add).toBeEnabled()
    await win.getByRole('button', { name: '设置' }).click()
    const prefs = win.locator('.preferences')
    await loading('.preferences', 'settings')
    await expect(prefs.getByText('自动继续上次审查')).toBeVisible()
    const initialHeight = await prefs.evaluate((el) => el.clientHeight)
    await release('preferences')
    await expect(win.getByRole('switch', { name: '自动继续上次审查' })).toBeChecked()
    expect(Math.abs((await prefs.evaluate((el) => el.clientHeight)) - initialHeight)).toBeLessThan(
      4,
    )
    await win.keyboard.press('Escape')
    await add.click()
    await loading('.commitReadout', 'version')
    await expect(win.getByRole('button', { name: '创建版本' })).toBeDisabled()
    await release('inspect')
    await expect(win.getByRole('alert')).toContainText('本机读取失败')
    await win.keyboard.press('Escape')
    await expect(win.getByRole('dialog')).toHaveCount(0)
    await expect(add).toBeDisabled()
    await expect(win.getByText('还没有本地项目')).toBeVisible()
    await release('progress')
    const example = win.getByRole('button', { name: '体验示例项目' })
    await example.click()
    await expect(example).toHaveClass(/ant-btn-loading/)
    await expect(add).not.toHaveClass(/ant-btn-loading/)
    await release('example')
    await loading('.viewport', 'preview')
    await expect(win.getByRole('button', { name: '通过并下一项' })).toBeDisabled()
    await release('preview')
    await expect(win.getByRole('button', { name: '重新加载' })).toBeVisible()
    await expect(win.locator('.viewport .ant-skeleton')).toHaveCount(0)
    await win.getByRole('button', { name: '重新加载' }).click()
    await win.getByLabel('平板 768 像素').click()
    await loading('.viewport', 'preview-tablet')
    await release('preview')
    await expect(win.locator('.viewport [role="alert"]')).toContainText('本机读取失败')
    await win.close()
    await expectBackground(app)
  } finally {
    await app.close()
  }
})

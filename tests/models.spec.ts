import { existsSync } from 'node:fs'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { authorize, expectBackground, launchBackground, logout, screenshot } from './support'

const button = (win: Page, name: string) => win.getByRole('button', { name, exact: true })
const models = (win: Page) => win.getByRole('tab', { name: '模型与用量' })

async function setup(app: ElectronApplication, delayed = false) {
  await app.evaluate(({ net, shell }, delayed) => {
    const calls: string[] = []
    Reflect.set(globalThis, 'calls', calls)
    let mode = delayed ? 'pause' : 'success'
    Reflect.set(globalThis, 'respond', (next: string) => {
      mode = next
    })
    shell.openExternal = async (url) => {
      calls.push(url)
      if (mode === 'offline') throw new Error('private server message')
    }
    net.fetch = async (url, init) => {
      if (
        String(url) === 'https://auth.openai.com/api/accounts/oauth/token' &&
        String(init?.body).includes('grant_type=refresh_token')
      ) {
        calls.push('refresh')
        return Response.json({
          refresh_token: 'rotated',
          access_token: 'synthetic-model-grant',
          expires_in: 3600,
        })
      }
      if (
        String(url) !== 'https://api.openai.com/v1/models' ||
        init?.method !== 'GET' ||
        new Headers(init.headers).get('authorization') !== 'Bearer synthetic-model-grant' ||
        init.body
      ) {
        calls.push('unexpected')
        throw new Error('unexpected')
      }
      calls.push('list')
      if (mode === 'pause')
        await new Promise<void>((resolve) => Reflect.set(globalThis, 'resume', resolve))
      if (mode === 'offline')
        return Response.json({ error: 'private server message' }, { status: 503 })
      if (mode === 'empty') return Response.json({ models: [] })
      return Response.json({
        models: [
          { visibility: 'list', slug: 'first', display_name: '模型甲' },
          { visibility: 'hide', slug: 'hidden', display_name: '不可选模型' },
          ...(mode === 'removed'
            ? []
            : [{ visibility: 'list', slug: 'second', display_name: '模型乙' }]),
        ],
      })
    }
  }, delayed)
}

const calls = (app: ElectronApplication) =>
  app.evaluate(() => Reflect.get(globalThis, 'calls') as string[])
const respond = (app: ElectronApplication, mode: string) =>
  app.evaluate((_, mode) => Reflect.get(globalThis, 'respond')(mode), mode)

async function expectAlignedActions(win: Page) {
  const offsets = await win.locator('.modelHeading').evaluate((row) => {
    const middle = (box: DOMRect) => box.y + box.height / 2
    const center = middle(row.getBoundingClientRect())
    const labels = [...row.querySelectorAll('button')].map((button) => {
      const label = document.createTreeWalker(button, NodeFilter.SHOW_TEXT).nextNode()
      if (!label) throw new Error('按钮缺少文字')
      const range = document.createRange()
      range.selectNodeContents(label)
      return middle(range.getBoundingClientRect()) - center
    })
    return {
      labels,
      icon: middle(row.querySelector('button svg')!.getBoundingClientRect()) - center,
    }
  })
  expect(offsets.labels).toHaveLength(2)
  expect(
    Math.abs(offsets.labels[0]! - offsets.labels[1]!),
    JSON.stringify(offsets),
  ).toBeLessThanOrEqual(0.5)
  expect(Math.abs(offsets.icon), JSON.stringify(offsets)).toBeLessThanOrEqual(1)
}

async function fromSettings(win: Page) {
  await button(win, '设置').click()
  await expect(win.getByRole('switch', { name: 'ChatGPT 对话记录' })).not.toBeChecked()
  await models(win).click()
}

test('显式打开才读可见模型，偏好跨进程保留，额度只打开官方固定地址', async () => {
  const profile = test.info().outputPath('profile')
  let app = await launchBackground(profile)
  try {
    let win = await app.firstWindow()
    await authorize(app, win, 'Plan', false, true, false, true)
    await setup(app, true)
    await button(win, '设置').click()
    await expect(win.getByRole('switch', { name: 'ChatGPT 对话记录' })).not.toBeChecked()
    expect(await calls(app)).toEqual([])
    await models(win).click()
    await expect(win.getByRole('tabpanel').locator('.ant-skeleton')).toBeVisible()
    await expect.poll(() => calls(app)).toEqual(['list'])
    await app.evaluate(() => Reflect.get(globalThis, 'resume')())
    const picker = win.getByRole('combobox', { name: '默认模型' })
    await picker.click()
    await expect(win.getByRole('option')).toHaveText(['模型甲', '模型乙'])
    await win.getByRole('option', { name: '模型乙' }).click()
    await expect(win.getByRole('tabpanel')).toContainText('模型乙')
    await expect(button(win, '清除选择')).toBeEnabled()
    await screenshot(win, 'models-selected')
    await expectAlignedActions(win)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(490, 590))
    await expect.poll(() => win.evaluate(() => window.innerWidth)).toBeLessThanOrEqual(500)
    await expectAlignedActions(win)
    await screenshot(win, 'models-compact')
    const rejected = await win.evaluate(async () => {
      const bridge = Reflect.get(window, 'viewPass')
      const state = await bridge.getState()
      if (state.status !== 'signed-in') throw new Error()
      return [
        await bridge.workspace(state.sessionId, 'setModel', {
          revision: 1,
          slug: 'hidden',
        }),
        await bridge.workspace(state.sessionId, 'manageUsage', {
          url: 'https://example.invalid',
        }),
      ]
    })
    expect(rejected.map((r) => r.ok)).toEqual([false, false])
    await button(win, '查看额度').click()
    await expect.poll(() => calls(app)).toEqual(['list', 'https://chatgpt.com/settings/usage'])
    await expectBackground(app)
    await app.close()
    app = await launchBackground(profile)
    win = await app.firstWindow()
    await expect(button(win, 'ChatGPT 账号与授权')).toBeVisible()
    await setup(app)
    await button(win, 'ChatGPT 账号与授权').click()
    await button(win, '模型与用量').click()
    await expect(models(win)).toHaveAttribute('aria-selected', 'true')
    await expect(win.getByRole('tabpanel')).toContainText('模型乙')
    expect(await calls(app)).toEqual(['refresh', 'list'])
    await respond(app, 'removed')
    await button(win, '刷新模型列表').click()
    await expect(win.getByRole('alert')).toContainText('不在当前可用列表')
    await button(win, '清除选择').click()
    await expect(button(win, '清除选择')).toHaveCount(0)
    await expect(win.getByRole('tabpanel')).not.toContainText('模型乙')
    await expectBackground(app)
  } finally {
    await app.close()
  }
})

test('列表为空和失败可恢复，切换未授权账号后不显示旧选择或请求模型', async () => {
  const app = await launchBackground(test.info().outputPath('profile'))
  try {
    const win = await app.firstWindow()
    await authorize(app, win, 'First', false, true)
    await setup(app)
    await respond(app, 'empty')
    await fromSettings(win)
    await expect(win.getByRole('alert')).toContainText('暂无可选模型')
    await respond(app, 'success')
    await button(win, '刷新模型列表').click()
    await win.getByRole('combobox', { name: '默认模型' }).click()
    await win.getByRole('option', { name: '模型甲' }).click()
    await expect(button(win, '清除选择')).toBeEnabled()
    await respond(app, 'offline')
    await button(win, '刷新模型列表').click()
    await expect(win.getByRole('alert')).toContainText('暂时无法获取模型列表')
    await expect(win.getByRole('tabpanel')).toContainText('模型甲')
    await button(win, '查看额度').click()
    await expect(win.getByText(/无法打开系统浏览器/)).toBeVisible()
    await expect(win.getByRole('dialog')).not.toContainText('private server message')
    await screenshot(win, 'models-offline')
    await respond(app, 'success')
    await button(win, '刷新模型列表').click()
    await expect(win.getByRole('combobox', { name: '默认模型' })).toBeEnabled()
    await win.keyboard.press('Escape')
    await expect(win.getByRole('dialog')).toHaveCount(0)
    await logout(win)
    await authorize(app, win, 'Second', false, false, true)
    await setup(app)
    await fromSettings(win)
    await expect(win.getByRole('alert')).toContainText('未授权')
    await expect(win.getByRole('tabpanel')).not.toContainText('模型甲')
    await expect(win.getByRole('combobox')).toHaveCount(0)
    expect(await calls(app)).toEqual([])
    await screenshot(win, 'models-not-granted')
    await expectBackground(app)
  } finally {
    await app.close()
  }
})

test('审查页账号气泡直接切换设置和模型下拉框，整段过程复用同一背景', async () => {
  const app = await launchBackground(test.info().outputPath('profile'))
  try {
    const win = await app.firstWindow()
    await authorize(app, win, 'Preview', false, true)
    await setup(app)
    await button(win, '体验示例项目').click()
    await expect(button(win, '通过并下一项')).toBeEnabled()
    const backdrop = win.locator('.viewport img')
    const gear = button(win, '设置')
    const account = button(win, 'ChatGPT 账号与授权')
    await account.click()
    await expect(button(win, '模型与用量')).toBeVisible()
    const first = await backdrop.elementHandle()
    await gear.click()
    await expect(win.getByRole('dialog')).toBeVisible({ timeout: 3000 })
    await expect(win.getByRole('tab', { name: '常规' })).toHaveAttribute('aria-selected', 'true')
    expect(await first.evaluate((node) => node.isConnected)).toBe(true)
    await win.keyboard.press('Escape')
    await expect(backdrop).toHaveCount(0)
    await expect(gear).toBeFocused()
    await account.click()
    await expect(button(win, '模型与用量')).toBeVisible()
    const second = await backdrop.elementHandle()
    await button(win, '模型与用量').click()
    await win.getByRole('combobox', { name: '默认模型' }).click()
    await expect(win.getByRole('option', { name: '模型乙' })).toBeVisible()
    await win.keyboard.press('Escape')
    await expect(win.locator('.ant-select-dropdown')).not.toBeVisible()
    await expect(win.getByRole('dialog')).toBeVisible()
    expect(await second.evaluate((node) => node.isConnected)).toBe(true)
    await win.keyboard.press('Escape')
    await expect(backdrop).toHaveCount(0)
    await expect(account).toBeFocused({ timeout: 2000 })
    await expect(button(win, '通过并下一项')).toBeEnabled()
    await expectBackground(app)
  } finally {
    await app.close()
  }
})

test('网页已交给浏览器但加载失败时，可从客户端查看、复制用量链接或查服务状态', async () => {
  const app = await launchBackground(test.info().outputPath('profile'))
  try {
    const win = await app.firstWindow()
    await authorize(app, win, 'Usage', false, false)
    await setup(app)
    await app.evaluate(({ clipboard, shell }) => {
      const log = Reflect.get(globalThis, 'calls') as string[]
      clipboard.writeText = async (value) => {
        if (Reflect.get(globalThis, 'writeDenied')) throw new Error('private data')
        log.push('copy ' + value)
      }
      shell.openPath = async (path) => {
        log.push('launch ' + path)
        return Reflect.get(globalThis, 'launchDenied') ? 'private data' : ''
      }
    })
    await fromSettings(win)
    const panel = win.getByRole('tabpanel')
    await expect(panel).toContainText('设置 → 用量')
    expect(await calls(app)).toEqual([])
    const usage = 'https://chatgpt.com/settings/usage'
    await button(win, '查看额度').click()
    await expect.poll(() => calls(app)).toEqual([usage])
    await expect(panel).not.toContainText('已打开')
    await button(win, '复制用量链接').click()
    await expect(panel.getByText('已复制', { exact: true })).toBeVisible()
    await button(win, '服务状态').click()
    const expected = [usage, 'copy ' + usage, 'https://status.openai.com/']
    await expect.poll(() => calls(app)).toEqual(expected)
    await screenshot(win, 'usage-recovery')
    if (
      process.platform === 'darwin' &&
      existsSync('/Applications/ChatGPT.app/Contents/Info.plist')
    ) {
      await app.evaluate(() => Reflect.set(globalThis, 'launchDenied', true))
      await button(win, '打开客户端').click()
      await expect(panel.getByText(/无法打开 ChatGPT 客户端/)).toBeVisible()
      await app.evaluate(() => Reflect.set(globalThis, 'launchDenied', false))
      await button(win, '打开客户端').click()
      const entry = 'launch /Applications/ChatGPT.app'
      expected.push(entry, entry)
      await expect.poll(() => calls(app)).toEqual(expected)
      await expect(panel.getByText(/无法打开 ChatGPT 客户端/)).toHaveCount(0)
    } else {
      await expect(button(win, '打开客户端')).toHaveCount(0)
    }
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]!.setSize(490, 590)
      Reflect.set(globalThis, 'writeDenied', true)
    })
    await button(win, '复制用量链接').click()
    await expect(panel.getByText(/复制失败/)).toBeVisible()
    await expect(panel).not.toContainText('private data')
    await screenshot(win, 'usage-compact')
    expect(
      await panel.locator('.modelUsage .ant-alert').evaluate((node) => {
        const container = node.closest('.preferences')!
        return node.getBoundingClientRect().bottom <= container.getBoundingClientRect().bottom + 1
      }),
    ).toBe(true)
    expect(
      await panel.locator('.modelUsage').evaluate((node) => node.scrollWidth <= node.clientWidth),
    ).toBe(true)
    await app.evaluate(() => Reflect.set(globalThis, 'writeDenied', false))
    await button(win, '复制用量链接').click()
    await expect(panel.getByText('已复制', { exact: true })).toBeVisible()
    await expect.poll(() => calls(app)).toEqual([...expected, 'copy ' + usage])
    await expectBackground(app)
  } finally {
    await app.close()
  }
})

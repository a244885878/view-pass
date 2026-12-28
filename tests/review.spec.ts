import { expect, test, type Page, type ElectronApplication } from '@playwright/test'
import { authorize, launchBackground, logout, expectBackground, screenshot } from './support'

const button = (win: Page, name: string) => win.getByRole('button', { name, exact: true })
function current(win: Page) {
  return win.locator('.studio>.reviewDirectory button[aria-current=true]')
}
function counter(win: Page) {
  return win.locator('.studio>.reviewInspector .progressCount b')
}
async function visible(app: ElectronApplication) {
  return app.evaluate(({ BrowserWindow, WebContentsView }) => {
    const view = BrowserWindow.getAllWindows()[0]?.contentView.children.find(
      (v) => v instanceof WebContentsView,
    )
    return view instanceof WebContentsView && view.getVisible()
  })
}
async function profile(app: ElectronApplication) {
  const win = await app.firstWindow()
  await authorize(app, win, 'Member', false, false)
  await button(win, '体验示例项目').click()
  await expect(button(win, '通过并下一项')).toBeEnabled()
  return win
}
async function pass(win: Page, n: number) {
  await button(win, n === 12 ? '确认通过' : '通过并下一项').click()
  await expect(counter(win)).toHaveText('已审 ' + n + '/12', { timeout: 3000 })
}

test('T09 逐页保存，重登恢复第二页，键盘跳过后重启仍为 8/12，手动勾选至全部完成', async () => {
  test.setTimeout(75000)
  const dir = test.info().outputPath('account')
  let app = await launchBackground(dir)
  try {
    let win = await profile(app)
    await expect(current(win)).toHaveText('课程目录')
    const address = win.getByRole('textbox', { name: '站内路径' })
    await address.press('Enter')
    await expect(button(win, '通过并下一项')).toBeEnabled()
    await expect(counter(win)).toHaveText('已审 0/12')
    await button(win, '通过并下一项').focus()
    await win.keyboard.press('Enter')
    await expect(current(win)).toHaveText('课程详情')
    await expect(counter(win)).toHaveText('已审 1/12')
    await logout(win)
    await authorize(app, win, 'Member', true, false)
    await expect(current(win)).toHaveText('课程详情')
    await expect(counter(win)).toHaveText('已审 1/12')
    await expect(win.getByRole('textbox', { name: '站内路径' })).toHaveValue('/courses/1')
    for (let n = 2; n <= 8; n++) await pass(win, n)
    const check = win.getByRole('checkbox', { name: '确认完成 课程浏览' })
    await expect(check).not.toBeChecked()
    await expect(win.getByRole('checkbox', { name: '确认完成 试听预约' })).toBeDisabled()
    await check.check()
    await expect(check).toBeChecked()
    await button(win, '跳过').focus()
    for (const name of ['取消预约', '预约试听 · 手机', '取消预约 · 手机', '预约试听']) {
      await win.keyboard.press('Enter')
      await expect(current(win)).toHaveText(name)
      await expect(counter(win)).toHaveText('已审 8/12')
    }
    await expect(button(win, '定位跳过项')).toHaveText('4跳过')
    await expect.poll(() => visible(app)).toBe(true)
    const icons = win.locator('.entryLink > svg[aria-label="已通过"]')
    await expect(icons).toHaveCount(8)
    expect(
      await icons.evaluateAll((nodes) =>
        nodes.every((icon) => {
          const box = icon.getBoundingClientRect()
          const item = icon.parentElement!.getBoundingClientRect()
          return (
            box.width > 0 &&
            box.left >= item.left &&
            box.right <= item.right &&
            box.top >= item.top &&
            box.bottom <= item.bottom
          )
        }),
      ),
    ).toBe(true)
    await screenshot(win, 'eight')
    await app.close()
    app = await launchBackground(dir)
    win = await app.firstWindow()
    await expect(current(win)).toHaveText('预约试听')
    await expect(counter(win)).toHaveText('已审 8/12')
    await expect(win.getByRole('checkbox', { name: '确认完成 课程浏览' })).toBeChecked()
    await button(win, '撤销').click()
    await expect(current(win)).toHaveText('取消预约 · 手机')
    await expect(button(win, '定位跳过项')).toHaveText('3跳过')
    for (let n = 9; n <= 12; n++) await pass(win, n)
    const final = win.getByRole('checkbox', { name: '确认完成 试听预约' })
    await expect(final).not.toBeChecked()
    await expect(win.getByText('所有项目已通过，请勾选模块。')).toBeVisible()
    await final.check()
    await expect(counter(win)).toHaveText('全部完成 12/12')
    await button(win, '项目列表').click()
    await expect(button(win, '查看审查')).toBeVisible()
    await expect(win.getByText('已确认完成 12/12')).toBeVisible()
    await app.close()
    app = await launchBackground(dir)
    win = await app.firstWindow()
    await expect(button(win, '查看审查')).toBeVisible()
    await button(win, '查看审查').click()
    await expect(counter(win)).toHaveText('全部完成 12/12')
    await button(win, '撤销').click()
    await expect(counter(win)).toHaveText('已审 11/12')
    await expect(win.getByRole('checkbox', { name: '确认完成 试听预约' })).toBeDisabled()
    await expectBackground(app)
  } finally {
    await app.close()
  }
})

test('补录入口、切换宽度和受阻说明均能续审，另一账号不继承进度', async () => {
  test.setTimeout(45000)
  const app = await launchBackground(test.info().outputPath('profile'))
  try {
    const win = await profile(app)
    const address = win.getByRole('textbox', { name: '站内路径' })
    await address.fill('/courses/3')
    await address.press('Enter')
    await expect(button(win, '通过并下一项')).toBeDisabled()
    await expect.poll(() => visible(app)).toBe(true)
    await win.locator('.returnLine').getByRole('button', { name: '添加入口' }).click()
    await expect.poll(() => visible(app)).toBe(false)
    const dialog = win.getByRole('dialog')
    await dialog.getByRole('combobox', { name: '所属模块' }).fill('更多课程')
    await dialog.getByRole('textbox', { name: '入口名称' }).fill('色彩入门')
    const path = dialog.getByRole('textbox', { name: '入口路径' })
    await expect(path).toHaveValue('/courses/3')
    await path.fill('https://outside.invalid/')
    await expect(button(win, '添加并打开')).toBeDisabled()
    await path.fill('/courses/3?access_token=dummy')
    await button(win, '添加并打开').click()
    await expect(dialog.getByText(/请使用不含登录凭据/)).toBeVisible()
    await path.fill('/courses/3')
    await dialog.getByText('平板 768').click()
    await screenshot(win, 'entry')
    await button(win, '添加并打开').click()
    await expect(current(win)).toHaveText('色彩入门')
    await expect(counter(win)).toHaveText('已审 0/13')
    await expect(button(win, '通过并下一项')).toBeEnabled()
    await win.getByLabel('手机 390 像素').click()
    await expect(button(win, '通过并下一项')).toBeDisabled()
    await button(win, '回到本项').click()
    await expect(button(win, '通过并下一项')).toBeEnabled()
    await button(win, '受阻').click()
    await expect(button(win, '保存并下一项')).toBeDisabled()
    await dialog.getByRole('textbox', { name: '受阻原因' }).fill('合成的受阻说明')
    await win.keyboard.press('Enter')
    await expect(dialog).toBeVisible()
    await button(win, '保存并下一项').click()
    await expect(current(win)).toHaveText('课程目录')
    await expect(button(win, '定位受阻项')).toHaveText('1受阻')
    await button(win, '定位受阻项').click()
    await expect(current(win)).toHaveText('色彩入门')
    await expect(win.getByText('合成的受阻说明')).toBeVisible()
    await button(win, '通过并下一项').click()
    await expect(counter(win)).toHaveText('已审 1/13')
    await button(win, '撤销').click()
    await expect(current(win)).toHaveText('色彩入门')
    await expect(win.getByText('合成的受阻说明')).toBeVisible()
    await logout(win)
    await authorize(app, win, 'Other', false, false, true)
    await expect(win.getByText('还没有本地项目')).toBeVisible()
    await button(win, '体验示例项目').click()
    await expect(counter(win)).toHaveText('已审 0/12')
    await expect(button(win, '色彩入门')).toHaveCount(0)
    await expect(win.getByText('合成的受阻说明')).toHaveCount(0)
    await expectBackground(app)
  } finally {
    await app.close()
  }
})

test('窄窗口目录、检查清单和工具栏可操作，切换弹窗保留画面并隔离预览交互', async () => {
  const app = await launchBackground(test.info().outputPath('profile'))
  try {
    const win = await profile(app)
    for (const width of [1061, 825, 810, 490]) {
      await app.evaluate(
        ({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0]!.setSize(w, 590),
        width,
      )
      await expect.poll(() => win.evaluate(() => innerWidth)).toBe(width)
      await expect
        .poll(() =>
          win.evaluate(() => {
            const rect = document.querySelector('.viewport')!.getBoundingClientRect()
            const buttons = document.querySelector('.reviewControls')!
            return (
              document.body.scrollWidth <= innerWidth &&
              document.body.scrollHeight <= innerHeight &&
              buttons.scrollWidth <= buttons.clientWidth &&
              rect.height > 190
            )
          }),
        )
        .toBe(true)
    }
    await screenshot(win, 'compact')
    await button(win, '打开审查目录').click()
    await expect.poll(() => visible(app)).toBe(false)
    await expect(win.getByRole('dialog').getByRole('textbox', { name: '搜索审查项' })).toBeVisible()
    await expect(win.locator('.viewport img')).toBeVisible()
    await screenshot(win, 'compact-directory')
    await win.getByRole('dialog').getByRole('textbox', { name: '搜索审查项' }).fill('选课')
    await button(win, '选课问卷 · 手机').click()
    await expect.poll(() => visible(app)).toBe(true)
    await expect(win.getByRole('textbox', { name: '站内路径' })).toHaveValue('/courses?panel=guide')
    await button(win, '通过并下一项').click()
    await expect(button(win, '打开检查清单')).toHaveText('1/12')
    await button(win, '打开检查清单').click()
    await expect.poll(() => visible(app)).toBe(false)
    await expect(win.getByRole('dialog').getByText('已审 1/12')).toBeVisible()
    await expect(win.locator('.viewport img')).toBeVisible()
    await screenshot(win, 'compact-stats')
    await win.keyboard.press('Escape')
    await expect.poll(() => visible(app)).toBe(true)
    await expectBackground(app)
  } finally {
    await app.close()
  }
})

test('补录到首模块后支持修正错误路径，目录和前后导航顺序相同', async () => {
  const app = await launchBackground(test.info().outputPath('profile'))
  try {
    const win = await profile(app)
    await button(win, '添加入口').click()
    const dialog = win.getByRole('dialog')
    await dialog.getByRole('textbox', { name: '入口名称' }).fill('更多课程')
    await dialog.getByRole('textbox', { name: '入口路径' }).fill('/courses/33')
    await button(win, '添加并打开').click()
    await expect(current(win)).toHaveText('更多课程')
    await expect(win.getByText('预览受阻')).toBeVisible()
    await expect(button(win, '通过并下一项')).toBeDisabled()
    await button(win, '修正入口').click()
    await dialog.getByRole('textbox', { name: '入口路径' }).fill('/courses/3')
    await button(win, '保存并打开').click()
    await expect(button(win, '通过并下一项')).toBeEnabled()
    await expect(counter(win)).toHaveText('已审 0/13')
    await button(win, '下一项').click()
    await expect(current(win)).toHaveText('预约试听')
    await button(win, '上一项').click()
    await expect(current(win)).toHaveText('更多课程')
    await button(win, '通过并下一项').click()
    await expect(counter(win)).toHaveText('已审 1/13')
    await button(win, '更多课程').click()
    await expect(button(win, '修正入口')).toHaveCount(0)
    await button(win, '重新审查本项').click()
    await button(win, '修正入口').click()
    await dialog.getByRole('textbox', { name: '入口路径' }).fill('/courses/4')
    await button(win, '保存并打开').click()
    await expect(button(win, '撤销')).toBeDisabled()
    await expect(counter(win)).toHaveText('已审 0/13')
    await expect(win.getByRole('textbox', { name: '站内路径' })).toHaveValue('/courses/4')
  } finally {
    await app.close()
  }
})

test('旧修订不能覆盖先提交的入口，弹窗失败后自动读回记录', async () => {
  const app = await launchBackground(test.info().outputPath('profile'))
  try {
    const win = await profile(app)
    await button(win, '添加入口').click()
    const dialog = win.getByRole('dialog')
    await dialog.getByRole('textbox', { name: '入口名称' }).fill('先提交的入口')
    await dialog.getByRole('textbox', { name: '入口路径' }).fill('/courses/2')
    // 用同一会话的另一请求先完成写入，模拟上次保存已有结果而界面尚未收到回执。
    expect(
      await win.evaluate(async () => {
        const bridge = Reflect.get(window, 'viewPass')
        const { sessionId } = await bridge.getState()
        const api = (key: string, params: object) => bridge.workspace(sessionId, key, params)
        const [progress] = (await api('progress', {})).value
        const key = { projectId: progress.projectId, versionId: progress.id }
        const { revision, currentId } = (await api('readReview', key)).value
        const input = { ...key, revision, currentId }
        const untrusted = await api('review', {
          ...input,
          action: { type: 'pass', runId: crypto.randomUUID() },
        })
        const add = await api('review', {
          ...input,
          action: {
            type: 'add',
            entry: {
              group: '课程浏览',
              name: '先提交的入口',
              width: 0,
              kind: 'page',
              route: '/courses/2',
            },
          },
        })
        return [untrusted.ok, add.ok]
      }),
    ).toEqual([false, true])
    await button(win, '添加并打开').click()
    await expect(dialog).toHaveCount(0)
    await expect(win.getByText(/已重新读取本机进度/)).toBeVisible()
    await expect(counter(win)).toHaveText('已审 0/13')
    await expect(current(win)).toHaveText('先提交的入口')
    await button(win, '重载记录').click()
    await expect(button(win, '先提交的入口')).toHaveCount(1)
    await expect(button(win, '通过并下一项')).toBeEnabled()
    await expectBackground(app)
  } finally {
    await app.close()
  }
})

test('对话偏好按账号隔离并默认关闭，设置不外发，关闭自动续审后仍能主动恢复', async () => {
  const dir = test.info().outputPath('settings')
  let app = await launchBackground(dir)
  try {
    let win = await profile(app)
    await pass(win, 1)
    await app.evaluate(({ net, shell }) => {
      const log: string[] = []
      Reflect.set(globalThis, 'externalCalls', log)
      shell.openExternal = async () => {
        log.push('shell')
      }
      net.fetch = async () => {
        log.push('network')
        throw new Error('设置不应调用远端')
      }
    })
    const option = (name: string) => win.getByRole('switch', { name })
    const chat = () => option('ChatGPT 对话记录')
    const codex = () => option('Codex 项目对话')
    const resume = () => option('自动继续上次审查')
    await button(win, '设置').click()
    await expect.poll(() => visible(app)).toBe(false)
    await expect(resume()).toBeChecked()
    await expect(chat()).not.toBeChecked()
    await expect(codex()).not.toBeChecked()
    await expect(win.locator('.viewport img')).toBeVisible()
    await screenshot(win, 'prefs')
    await chat().click()
    await expect(chat()).toBeChecked()
    await expect(codex()).not.toBeChecked()
    await resume().click()
    await expect(resume()).not.toBeChecked()
    await win.keyboard.press('Escape')
    await expect.poll(() => visible(app)).toBe(true)
    expect(await app.evaluate(() => Reflect.get(globalThis, 'externalCalls'))).toEqual([])
    await app.close()
    app = await launchBackground(dir)
    win = await app.firstWindow()
    await expect(button(win, '继续审查')).toBeVisible()
    await button(win, '设置').click()
    await expect(resume()).not.toBeChecked()
    await expect(chat()).toBeChecked()
    await expect(codex()).not.toBeChecked()
    await chat().click()
    await expect(chat()).not.toBeChecked()
    await codex().click()
    await expect(codex()).toBeChecked()
    await win.keyboard.press('Escape')
    await button(win, '继续审查').click()
    await expect(current(win)).toHaveText('课程详情')
    await expect(counter(win)).toHaveText('已审 1/12')
    await logout(win)
    await authorize(app, win, 'Separate', false, true, true)
    await button(win, '设置').click()
    await expect(chat()).not.toBeChecked()
    await expect(codex()).not.toBeChecked()
    await expect(resume()).toBeChecked()
    await expectBackground(app)
  } finally {
    await app.close()
  }
})

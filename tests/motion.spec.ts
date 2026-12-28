import { expect, test, type Page, type ElectronApplication } from '@playwright/test'
import { authorize, expectBackground, launchBackground, logout, screenshot } from './support'

async function observeMotion(win: Page) {
  await win.evaluate(() => {
    const finished: string[] = []
    Reflect.set(window, 'finishedLeaves', finished)
    document.addEventListener(
      'animationend',
      (e) => {
        if (!(e.target instanceof HTMLElement) || !e.target.className.includes('-leave')) return
        for (const name of ['ant-modal', 'ant-modal-mask', 'ant-popover', 'ant-select-dropdown'])
          if (e.target.classList.contains(name)) finished.push(name)
      },
      true,
    )
  })
  return () => win.evaluate(() => Reflect.get(window, 'finishedLeaves') as string[])
}

async function review(app: ElectronApplication) {
  const win = await app.firstWindow()
  win.setDefaultTimeout(5000)
  await authorize(app, win, 'Motion', false, false)
  await win.getByRole('button', { name: '体验示例项目' }).click()
  await expect(win.getByRole('button', { name: '通过并下一项' })).toBeEnabled()
  return win
}

test('设置面板和遮罩都播完 Ant Design 退出动画', async () => {
  const app = await launchBackground(test.info().outputPath('profile'))
  try {
    const win = await review(app)
    const leaves = await observeMotion(win)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(1800, 1054))
    const button = win.getByRole('button', { name: '设置' })
    await button.focus()
    await button.press('Enter')
    await expect(win.getByRole('switch', { name: '自动继续上次审查' })).toBeChecked()
    await expect(win.locator('.ant-modal')).not.toHaveClass(/-appear|-enter/)
    await expect(win.locator('.viewport img')).toBeVisible()
    await screenshot(win, 'wide-settings')
    await win.keyboard.press('Escape')
    await expect(win.getByRole('dialog')).toBeHidden()
    expect(await leaves()).toEqual(expect.arrayContaining(['ant-modal', 'ant-modal-mask']))
    await expect(button).toBeFocused()
    await expectBackground(app)
  } finally {
    await app.close()
  }
})

test('弹窗下保留当时的审查画面，关闭后原页面滚动位置和输入保持不变', async () => {
  const app = await launchBackground(test.info().outputPath('profile'))
  try {
    const win = await review(app)
    const preview = (init = false) =>
      app.evaluate(async ({ BrowserWindow, WebContentsView }, init) => {
        const view = BrowserWindow.getAllWindows()[0]!.contentView.children.find(
          (v) => v instanceof WebContentsView,
        )
        if (!(view instanceof WebContentsView)) throw Error('没有预览')
        if (init)
          await view.webContents.executeJavaScript(`
        document.body.style.minHeight = '3000px'
        const marker = document.createElement('input')
        marker.id = 'motion-test'
        marker.value = '正在填的内容'
        marker.style.cssText = 'position:fixed;inset:0 auto auto 0;width:140px;height:70px;background:#12fc47;border:none;z-index:99999'
        document.body.append(marker)
        window.scrollTo(0, 135)
        void 0
      `)
        return {
          id: view.webContents.id,
          visible: view.getVisible(),
          state: await view.webContents.executeJavaScript(
            "[scrollY, document.getElementById('motion-test')?.value]",
          ),
        }
      }, init)
    const before = await preview(true)
    expect(before).toMatchObject({ visible: true, state: [135, '正在填的内容'] })
    await win.getByRole('button', { name: '设置' }).click()
    await expect(win.getByRole('dialog')).toBeVisible()
    await expect.poll(async () => (await preview()).visible).toBe(false)
    const backdrop = win.locator('.viewport img')
    await expect(backdrop).toBeVisible({ timeout: 1500 })
    await screenshot(win, 'review-under-settings')
    expect(
      await backdrop.evaluate((image: HTMLImageElement) => {
        const context = document.createElement('canvas').getContext('2d')!
        context.drawImage(image, 0, 0)
        const [r, g, b] = context.getImageData(15, 15, 1, 1).data
        return r! < 60 && g! > 200 && b! < 100
      }),
    ).toBe(true)
    await win.locator('.ant-modal-close').click()
    await expect.poll(() => preview()).toEqual(before)
    await expect(backdrop).toHaveCount(0)
    await expectBackground(app)
  } finally {
    await app.close()
  }
})

test('账号气泡、审查目录、添加入口和下拉框逐层退出，期间不释放画面', async () => {
  const app = await launchBackground(test.info().outputPath('profile'))
  try {
    const win = await review(app)
    const leaves = await observeMotion(win)
    const backdrop = win.locator('.viewport img')
    const dialog = win.getByRole('dialog')
    const account = win.getByRole('button', { name: 'ChatGPT 账号与授权' })
    await account.click()
    await expect(win.locator('.accountDetails')).toBeVisible()
    await expect(backdrop).toBeVisible()
    await account.click()
    await expect.poll(leaves).toContain('ant-popover')
    await expect(backdrop).toHaveCount(0)

    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(490, 590))
    await win.getByRole('button', { name: '打开审查目录' }).click()
    await expect(backdrop).toBeVisible()
    const frame = await backdrop.elementHandle()
    await dialog.getByRole('button', { name: '添加入口' }).click()
    await expect(dialog.getByText('添加审查入口')).toBeVisible()
    expect(await leaves()).toContain('ant-modal')
    expect(await frame.evaluate((node) => node.isConnected)).toBe(true)
    await dialog.getByRole('combobox', { name: '所属模块' }).click()
    await expect(win.locator('.ant-select-dropdown')).toBeVisible()
    await win.keyboard.press('Escape')
    await expect.poll(leaves).toContain('ant-select-dropdown')
    await expect(dialog).toBeVisible()
    expect(await frame.evaluate((node) => node.isConnected)).toBe(true)
    await dialog.getByRole('button', { name: /取\s*消/ }).click()
    await expect(backdrop).toHaveCount(0)
    expect((await leaves()).filter((name) => name === 'ant-modal')).toHaveLength(2)
    await expect(win.getByRole('button', { name: '通过并下一项' })).toBeEnabled()
    await expectBackground(app)
  } finally {
    await app.close()
  }
})

test('登录、版本保存和退出确认后保留退场，取消编辑不残留草稿', async () => {
  const app = await launchBackground(test.info().outputPath('profile'))
  try {
    const win = await app.firstWindow()
    const leaves = await observeMotion(win)
    const count = async () => (await leaves()).filter((name) => name === 'ant-modal').length
    await review(app)
    expect(await count()).toBe(1)
    await win.getByRole('button', { name: '项目列表', exact: true }).click()
    const edit = win.getByRole('button', { name: /编辑版本 / })
    await edit.click()
    const input = win.getByRole('textbox', { name: '版本名称' })
    const initial = await input.inputValue()
    await input.fill('不应残留')
    await win.locator('.ant-modal-wrap').click({ position: { x: 5, y: 5 } })
    await expect.poll(count).toBe(2)
    await edit.click()
    await expect(input).toHaveValue(initial)
    await input.fill('测试编辑动画')
    await win
      .getByRole('dialog')
      .getByRole('button', { name: /保\s*存/ })
      .click()
    await expect(win.getByRole('heading', { name: '测试编辑动画' })).toBeVisible()
    expect(await count()).toBe(3)
    await logout(win)
    await expect.poll(count).toBe(4)
    await expectBackground(app)
  } finally {
    await app.close()
  }
})

test('预览采集没有响应时，仍能操作设置和返回原页面', async () => {
  const app = await launchBackground(test.info().outputPath('profile'))
  try {
    const win = await review(app)
    await app.evaluate(({ BrowserWindow, WebContentsView }) => {
      const view = BrowserWindow.getAllWindows()[0]!.contentView.children.find(
        (v) => v instanceof WebContentsView,
      )
      if (!(view instanceof WebContentsView)) throw Error('没有预览')
      view.webContents.capturePage = () => new Promise(() => {})
    })
    await win.getByRole('button', { name: '设置' }).click()
    await expect(win.getByRole('dialog')).toBeVisible()
    await expect(win.getByText(/预览已暂停/)).toBeVisible()
    await expect(win.getByRole('button', { name: '通过并下一项' })).toBeDisabled()
    await win.keyboard.press('Escape')
    await expect(win.getByRole('button', { name: '通过并下一项' })).toBeEnabled()
    await expect(win.getByText(/预览已暂停/)).toHaveCount(0)
    await expectBackground(app)
  } finally {
    await app.close()
  }
})
test('打开设置时，原生预览隐藏前工作台已绘制背景', async () => {
  const app = await launchBackground(test.info().outputPath('profile'))
  try {
    const win = await review(app)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(1800, 1054))
    await expect
      .poll(() => win.locator('.viewport').evaluate((el) => el.clientWidth))
      .toBeGreaterThan(1100)
    await app.evaluate(async ({ BrowserWindow, WebContentsView }) => {
      const host = BrowserWindow.getAllWindows()[0]!
      const view = host.contentView.children.find((v) => v instanceof WebContentsView)
      if (!(view instanceof WebContentsView)) throw Error('没有预览')
      // 用一块纯色标记预览，只取主窗口像素，防止原生视图遮住白帧。
      await view.webContents.executeJavaScript(`
        const chip = document.createElement('div')
        chip.style.cssText = 'position:fixed;left:0;top:0;width:96px;height:72px;z-index:999999;background:#12fc47'
        document.body.append(chip)
        new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(1))))
      `)
      const pixels: Promise<boolean>[] = []
      Reflect.set(globalThis, 'backdropChecks', pixels)
      const setVisible = view.setVisible.bind(view)
      view.setVisible = (show) => {
        if (!show && view.getVisible()) {
          const { x, y } = view.getBounds()
          pixels.push(
            host.webContents
              .capturePage({ x: x + 24, y: y + 24, width: 4, height: 4 })
              .then((image) => {
                const [b, g, r] = image.toBitmap()
                return g! > r! + 40 && g! > b! + 40
              }),
          )
        }
        setVisible(show)
      }
    })
    for (let i = 0; i < 3; i++) {
      await win.getByRole('button', { name: '设置' }).click()
      await expect(win.getByRole('dialog')).toBeVisible()
      await expect(win.locator('.viewport img')).toBeVisible()
      await win.keyboard.press('Escape')
      await expect(win.locator('.viewport img')).toHaveCount(0)
    }
    const samples = await app.evaluate(() => Promise.all(Reflect.get(globalThis, 'backdropChecks')))
    expect(samples).toEqual([true, true, true])
    await expectBackground(app)
  } finally {
    await app.close()
  }
})

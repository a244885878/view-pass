import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  app,
  BrowserWindow,
  ipcMain,
  nativeImage,
  net,
  powerMonitor,
  protocol,
  shell,
  type IpcMainInvokeEvent,
} from 'electron'
import { AuthSession, chatGPTProvider } from '@viewpass/auth'
import { channels } from '@viewpass/shared'
import { registrationStore } from './registration'
import { workspace } from './workspace'
import { scheme } from './preview'
import { installMenu } from './menu'
import { pruneRuntimes } from './runtime-cache'

protocol.registerSchemesAsPrivileged([
  {
    scheme,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
])

// 自动化测试保留真实渲染和 IPC，全程不展示原生窗口或切换前台应用。
const backgroundTest = !app.isPackaged && process.env.VIEWPASS_TEST_BACKGROUND === '1'
const startHidden = process.platform === 'darwin' && app.commandLine.hasSwitch('start-hidden')
if (backgroundTest && process.platform === 'darwin') app.setActivationPolicy('accessory')

function rendererURL() {
  const dev = import.meta.env.DEV && !app.isPackaged && process.env.ELECTRON_RENDERER_URL
  if (dev) {
    const url = new URL(dev)
    if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1')
      throw new Error('开发服务地址无效')
    return url.href
  }
  return pathToFileURL(join(import.meta.dirname, '../renderer/index.html')).href
}

function launch() {
  const entry = rendererURL()
  const iconPath = join(app.getAppPath(), 'resources/viewpass.png')
  const icon = nativeImage.createFromPath(iconPath)
  if (!backgroundTest && !icon.isEmpty()) app.dock?.setIcon(icon)
  const win = new BrowserWindow({
    title: 'ViewPass',
    icon,
    width: 1320,
    height: 860,
    minWidth: 490,
    minHeight: 590,
    backgroundColor: '#ffffff',
    show: false,
    focusable: !backgroundTest,
    skipTaskbar: backgroundTest,
    webPreferences: {
      backgroundThrottling: !backgroundTest,
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  })
  const web = win.webContents
  web.setWindowOpenHandler(() => ({ action: 'deny' }))
  web.on('will-navigate', (event) => event.preventDefault())
  web.on('will-redirect', (event) => event.preventDefault())
  web.session.setPermissionCheckHandler(() => false)
  web.session.setPermissionRequestHandler((_sender, _permission, answer) => answer(false))

  const login = chatGPTProvider(
    (url) => shell.openExternal(url),
    (url, init) => net.fetch(url instanceof URL ? url.href : url, init),
  )
  let waitingForBrowser = false
  const auth = new AuthSession(
    registrationStore(join(app.getPath('userData'), 'auth')),
    login,
    (state) => {
      if (web.isDestroyed()) return
      web.send(channels.change, state)
      const focus = waitingForBrowser && state.status === 'signed-in'
      waitingForBrowser = state.status === 'pending'
      if (focus && !backgroundTest) {
        if (win.isMinimized()) win.restore()
        win.show()
        win.focus()
      }
    },
  )

  function trusted(event: IpcMainInvokeEvent) {
    if (
      event.sender !== web ||
      event.senderFrame !== web.mainFrame ||
      event.senderFrame.url !== entry
    ) {
      throw new Error('未知的请求来源')
    }
  }
  const enableMenu = installMenu(win, iconPath)
  ipcMain.on(channels.menuEnabled, (event, action: unknown, enabled: unknown) => {
    trusted(event)
    enableMenu(action, enabled)
  })
  const command = workspace(win, auth)
  ipcMain.handle(channels.workspace, (event, id: unknown, action: unknown, args: unknown) => {
    trusted(event)
    return command(id, action, args)
  })
  ipcMain.handle(channels.state, (event) => {
    trusted(event)
    return auth.getState()
  })
  ipcMain.handle(channels.signIn, (event, account: unknown, confirmed: unknown) => {
    trusted(event)
    if (
      (account !== null &&
        (typeof account !== 'number' || !Number.isSafeInteger(account) || account < 0)) ||
      confirmed !== true
    )
      throw new Error('无效的登录请求')
    void auth.signIn(account)
  })
  ipcMain.handle(channels.cancel, (event) => {
    trusted(event)
    auth.cancel()
  })
  ipcMain.handle(channels.signOut, (event, sessionId: unknown) => {
    trusted(event)
    if (typeof sessionId !== 'string') throw new Error('无效的退出请求')
    void auth.signOut(sessionId)
  })

  powerMonitor.on('resume', () => auth.getState())
  win.on('focus', () => auth.getState())
  if (!backgroundTest) {
    win.once('ready-to-show', () => {
      if (!startHidden) win.show()
      // 后台启动时等用户点击 Dock 图标才显示窗口。
      if (process.platform === 'darwin') app.on('activate', () => win.show())
    })
    if (startHidden && !app.isPackaged) {
      win.on('page-title-updated', (_event, title) => {
        if (title === 'ViewPass · 工作台' || title === 'ViewPass · 登录')
          console.info(title, win.isVisible() ? '已显示' : '已在后台加载')
      })
    }
  }
  win.on('closed', () => {
    auth.close()
    app.quit()
  })
  if (process.platform === 'darwin' && !app.isPackaged) {
    // 新运行时成功加载工作台或登录页后再回收旧版本，清理失败不影响启动。
    web.once('did-finish-load', () => {
      if (web.getURL() === entry)
        void pruneRuntimes(app.getAppPath()).catch(() => {
          console.warn('无法核对本机运行时，已跳过本次清理。')
        })
    })
  }
  void win.loadURL(entry)
  void auth.start()
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (backgroundTest) return
    const [win] = BrowserWindow.getAllWindows()
    if (win?.isMinimized()) win.restore()
    if (win && !win.isVisible()) win.show()
    win?.focus()
  })
  void app.whenReady().then(launch)
}

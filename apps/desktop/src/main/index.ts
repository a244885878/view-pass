import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  app,
  BrowserWindow,
  ipcMain,
  nativeImage,
  net,
  powerMonitor,
  shell,
  type IpcMainInvokeEvent,
} from 'electron'
import { AuthSession, createChatGPTLogin } from '@viewpass/auth'
import { channels } from '@viewpass/shared'
import { registrationStore } from './registration'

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
  const icon = nativeImage.createFromPath(join(app.getAppPath(), 'resources/viewpass.png'))
  if (!icon.isEmpty()) app.dock?.setIcon(icon)
  const win = new BrowserWindow({
    title: 'ViewPass',
    icon,
    width: 1320,
    height: 860,
    minWidth: 490,
    minHeight: 590,
    backgroundColor: '#ffffff',
    show: false,
    webPreferences: {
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

  const login = createChatGPTLogin(
    (url) => shell.openExternal(url),
    (url, init) => net.fetch(url instanceof URL ? url.href : url, init),
  )
  const auth = new AuthSession(
    registrationStore(join(app.getPath('userData'), 'auth')),
    login,
    (state) => {
      if (web.isDestroyed()) return
      web.send(channels.change, state)
      if (state.status === 'signed-in') {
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
  ipcMain.handle(channels.state, (event) => {
    trusted(event)
    return auth.getState()
  })
  ipcMain.handle(channels.signIn, (event, newAccount: unknown, confirmed: unknown) => {
    trusted(event)
    if (typeof newAccount !== 'boolean' || confirmed !== true) throw new Error('无效的登录请求')
    void auth.signIn(newAccount)
  })
  ipcMain.handle(channels.cancel, (event) => {
    trusted(event)
    auth.cancel()
  })
  ipcMain.handle(channels.signOut, (event) => {
    trusted(event)
    auth.signOut()
  })

  powerMonitor.on('resume', () => auth.getState())
  win.on('focus', () => auth.getState())
  win.once('ready-to-show', () => win.show())
  win.on('closed', () => {
    auth.signOut()
    app.quit()
  })
  void win.loadURL(entry)
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows()
    if (win?.isMinimized()) win.restore()
    win?.focus()
  })
  void app.whenReady().then(launch)
}

import { app, Menu, type BrowserWindow, type MenuItemConstructorOptions } from 'electron'
import { channels, type MenuAction } from '@viewpass/shared'

export function installMenu(win: BrowserWindow, iconPath: string) {
  const mac = process.platform === 'darwin'
  app.setAboutPanelOptions({
    applicationName: 'ViewPass',
    applicationVersion: app.getVersion(),
    version: '',
    iconPath,
  })
  function command(id: MenuAction, label: string, accelerator: string): MenuItemConstructorOptions {
    return {
      id,
      label,
      accelerator,
      enabled: false,
      click: (item) => {
        if (item.enabled && !win.isDestroyed()) win.webContents.send(channels.menuAction, id)
      },
    }
  }

  const application: MenuItemConstructorOptions[] = [
    { role: 'about', label: '关于 ViewPass' },
    { type: 'separator' },
    command('settings', '设置…', 'CmdOrCtrl+,'),
  ]
  if (mac)
    application.push(
      { type: 'separator' },
      { role: 'hide', label: '隐藏 ViewPass' },
      { role: 'hideOthers', label: '隐藏其他应用' },
      { role: 'unhide', label: '显示全部' },
    )
  application.push({ type: 'separator' }, { role: 'quit', label: '退出 ViewPass' })

  const menu = Menu.buildFromTemplate([
    { label: 'ViewPass', submenu: application },
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '复制' },
        { role: 'paste', label: '粘贴' },
        { role: 'pasteAndMatchStyle', label: '粘贴并匹配样式' },
        { role: 'selectAll', label: '全选' },
      ],
    },
    {
      label: '显示',
      submenu: [
        command('refreshPreview', '刷新预览', 'CmdOrCtrl+R'),
        { type: 'separator' },
        { role: 'togglefullscreen', label: '切换全屏' },
      ],
    },
    {
      label: '窗口',
      submenu: [
        { role: 'minimize', label: '最小化' },
        ...(mac ? [{ role: 'zoom' as const, label: '缩放窗口' }] : []),
        { type: 'separator' },
        { role: 'close', label: '关闭窗口' },
      ],
    },
  ])
  Menu.setApplicationMenu(menu)

  function enable(action: unknown, enabled: unknown) {
    if (action !== 'settings' && action !== 'refreshPreview') return
    const item = menu.getMenuItemById(action)
    if (item) item.enabled = enabled === true
  }
  function reset() {
    enable('settings', false)
    enable('refreshPreview', false)
  }
  win.webContents.on('render-process-gone', reset)
  win.webContents.on('did-start-navigation', (event) => {
    if (event.isMainFrame && !event.isSameDocument) reset()
  })
  return enable
}

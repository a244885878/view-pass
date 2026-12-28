import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { channels, type AuthBridge, type AuthState, type MenuBridge } from '@viewpass/shared'
import type { ProjectBridge, PreviewListener } from '@viewpass/projects/contracts'

const auth: AuthBridge &
  MenuBridge & {
    workspace: ProjectBridge
    onPreview: (listener: PreviewListener) => () => void
  } = {
  onMenu(action, listener) {
    const handle = (_event: IpcRendererEvent, id: unknown) => {
      if (id === action) listener()
    }
    ipcRenderer.on(channels.menuAction, handle)
    ipcRenderer.send(channels.menuEnabled, action, true)
    return () => {
      ipcRenderer.removeListener(channels.menuAction, handle)
      ipcRenderer.send(channels.menuEnabled, action, false)
    }
  },
  onPreview: (listener) => {
    const handle = (_event: IpcRendererEvent, ...args: Parameters<PreviewListener>) =>
      listener(...args)
    ipcRenderer.on(channels.preview, handle)
    return () => ipcRenderer.removeListener(channels.preview, handle)
  },
  workspace: (id, action, args) => ipcRenderer.invoke(channels.workspace, id, action, args),
  getState: () => ipcRenderer.invoke(channels.state),
  signIn: (account, confirmed) => ipcRenderer.invoke(channels.signIn, account, confirmed),
  cancel: () => ipcRenderer.invoke(channels.cancel),
  signOut: (sessionId) => ipcRenderer.invoke(channels.signOut, sessionId),
  onChange(listener) {
    const handle = (_: IpcRendererEvent, state: AuthState) => listener(state)
    ipcRenderer.on(channels.change, handle)
    return () => ipcRenderer.removeListener(channels.change, handle)
  },
}
contextBridge.exposeInMainWorld('viewPass', auth)

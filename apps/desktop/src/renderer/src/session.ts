import { create } from 'zustand'
import type { AuthBridge, AuthState, MenuBridge } from '@viewpass/shared'
import type { ProjectBridge, PreviewListener } from '@viewpass/projects/contracts'

declare global {
  interface Window {
    viewPass: AuthBridge &
      MenuBridge & {
        workspace: ProjectBridge
        onPreview: (listener: PreviewListener) => () => void
      }
  }
}

type View = AuthState | { status: 'loading' | 'disconnected' }

export const useSession = create<{ view: View }>(() => ({ view: { status: 'loading' } }))

function disconnected() {
  useSession.setState({ view: { status: 'disconnected' } })
}

export function connect() {
  if (!window.viewPass) return disconnected()
  let updated = false
  const unsubscribe = window.viewPass.onChange((view) => {
    updated = true
    useSession.setState({ view })
  })
  window.viewPass
    .getState()
    .then((view) => {
      if (!updated) useSession.setState({ view })
    })
    .catch(disconnected)
  if (import.meta.hot) import.meta.hot.dispose(unsubscribe)
}

export const signIn = (account: number | null) =>
  window.viewPass.signIn(account, true).catch(disconnected)
export const cancel = () => window.viewPass.cancel().catch(disconnected)
export const signOut = (sessionId: string) => window.viewPass.signOut(sessionId).catch(disconnected)

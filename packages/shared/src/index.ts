// 只暴露本次界面所需的状态。账号槽位可选，实际身份及文件分区只由主进程决定。
export type SignInIssue =
  | 'cancelled'
  | 'denied'
  | 'timeout'
  | 'browser'
  | 'listener'
  | 'client'
  | 'callback'
  | 'network'
  | 'exchange'
  | 'identity'
  | 'storage'
  | 'cleanup'
  | 'expired'
  | 'revocation'
  | 'unknown'

export type SignedIn = {
  status: 'signed-in'
  sessionId: string
  displayName: string
  account: number
  planGranted: boolean
  persistent: boolean
  expiresAt: number
}
export type AuthState =
  | { status: 'signed-out'; accounts: number; recent: number | null; issue?: SignInIssue }
  | { status: 'pending' | 'restoring' | 'signing-out' }
  | SignedIn

export interface AuthBridge {
  getState(): Promise<AuthState>
  signIn(account: number | null, confirmed: true): Promise<void>
  cancel(): Promise<void>
  signOut(sessionId: string): Promise<void>
  onChange(listener: (state: AuthState) => void): () => void
}

export type MenuAction = 'settings' | 'refreshPreview'
export type MenuBridge = { onMenu: (action: MenuAction, listener: () => void) => () => void }

export const channels = {
  menuAction: 'menu:action',
  menuEnabled: 'menu:enabled',
  state: 'auth:state',
  signIn: 'auth:sign-in',
  cancel: 'auth:cancel',
  signOut: 'auth:sign-out',
  change: 'auth:change',
  workspace: 'workspace:command',
  preview: 'workspace:preview',
} as const

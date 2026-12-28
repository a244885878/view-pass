// 只有本地界面需要的信息可以穿过预加载桥。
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
  | 'expired'
  | 'unknown'

export type AuthState =
  | { status: 'signed-out'; hasRegistration: boolean; issue?: SignInIssue }
  | { status: 'pending' }
  | { status: 'signed-in'; displayName: string }

export interface AuthBridge {
  getState(): Promise<AuthState>
  signIn(newAccount: boolean, confirmed: true): Promise<void>
  cancel(): Promise<void>
  signOut(): Promise<void>
  onChange(listener: (state: AuthState) => void): () => void
}

export const channels = {
  state: 'auth:state',
  signIn: 'auth:sign-in',
  cancel: 'auth:cancel',
  signOut: 'auth:sign-out',
  change: 'auth:change',
} as const

import type { AuthState, SignInIssue } from '@viewpass/shared'
import { AuthError } from './errors'
import type { Authenticate, Registration } from './openai'

export interface RegistrationStore {
  hasRegistration(): boolean
  hostId(): string
  load(): Promise<Registration>
  save(registration: Registration, signal: AbortSignal): Promise<void>
}

const loginWindow = 10 * 60 * 1000

export class AuthSession {
  private snapshot: AuthState
  private pending?: AbortController
  private timer?: ReturnType<typeof setTimeout>
  private deadline = 0

  constructor(
    private readonly store: RegistrationStore,
    private readonly authenticate: Authenticate,
    private readonly publish: (state: AuthState) => void,
  ) {
    this.snapshot = { status: 'signed-out', hasRegistration: store.hasRegistration() }
  }

  getState(): AuthState {
    if (this.snapshot.status !== 'signed-out' && Date.now() >= this.deadline) {
      this.lock(this.snapshot.status === 'pending' ? 'timeout' : 'expired')
    }
    return this.snapshot
  }

  private update(state: AuthState, deadline = 0) {
    clearTimeout(this.timer)
    this.snapshot = state
    this.deadline = deadline
    if (deadline) this.scheduleCheck()
    this.publish(state)
  }

  private scheduleCheck() {
    this.timer = setTimeout(
      () => {
        if (this.getState().status !== 'signed-out') this.scheduleCheck()
      },
      Math.min(2_147_483_647, Math.max(0, this.deadline - Date.now())),
    )
  }

  private lock(issue?: SignInIssue) {
    this.pending?.abort()
    this.pending = undefined
    this.update({ status: 'signed-out', hasRegistration: this.store.hasRegistration(), issue })
  }

  cancel() {
    if (this.pending) this.lock('cancelled')
  }

  signOut() {
    this.lock()
  }

  async signIn(newAccount = false) {
    if (this.getState().status !== 'signed-out') return
    const attempt = new AbortController()
    this.pending = attempt
    this.update({ status: 'pending' }, Date.now() + loginWindow)
    // 每次异步返回后核对尝试和时限，包含电脑休眠后计时器尚未触发的情形。
    const active = () => this.pending === attempt && this.getState().status === 'pending'
    try {
      const hostId = this.store.hostId()
      const registration =
        !newAccount && this.store.hasRegistration() ? await this.store.load() : undefined
      if (!active()) return
      const identity = await this.authenticate({
        hostId,
        registration,
        signal: attempt.signal,
      })
      if (!active()) return
      if (identity.expiresAt <= Date.now()) throw new AuthError('expired')
      if (!registration) {
        const { clientId, subject } = identity
        await this.store.save({ clientId, subject }, attempt.signal)
      }
      if (!active()) return
      if (identity.expiresAt <= Date.now()) throw new AuthError('expired')
      this.pending = undefined
      this.update({ status: 'signed-in', displayName: identity.displayName }, identity.expiresAt)
    } catch (error) {
      if (active()) this.lock(error instanceof AuthError ? error.issue : 'unknown')
    }
  }
}

import { randomUUID } from 'node:crypto'
import type { AuthState, SignInIssue } from '@viewpass/shared'
import { AuthError } from './errors'
import {
  partition,
  restoreIdentity,
  type Credentials,
  type Registration,
  type VerifiedIdentity,
} from './identity'
import type { IdentityProvider } from './openai'
import { ModelError, type PlanModel } from './models'

interface Accounts {
  profiles: Registration[]
  recent: number | null
}

export interface RegistrationStore {
  hostId(): string
  load(): Promise<Accounts>
  read(account: Registration): Promise<Credentials | undefined>
  save(accounts: Accounts, identity: VerifiedIdentity, canCommit: () => boolean): Promise<boolean>
  disableResume(): void
  clear(account: Registration): void
}

const loginWindow = 10 * 60 * 1000

interface Active {
  id: string
  identity: VerifiedIdentity
  persistent: boolean
  owner: AbortController
  access: AbortController
  revocable: VerifiedIdentity
  refreshing?: Promise<void>
  readingModels?: Promise<PlanModel[]>
  selectable?: PlanModel[]
  refreshAt: number
}

export class AuthSession {
  private snapshot: AuthState = { status: 'restoring' }
  private accounts: Accounts = { profiles: [], recent: null }
  private pending?: AbortController
  private active?: Active
  private timer?: ReturnType<typeof setTimeout>
  private deadline = 0
  private closed = false
  private writable = true

  constructor(
    private readonly store: RegistrationStore,
    private readonly provider: IdentityProvider,
    private readonly publish: (state: AuthState) => void,
  ) {}

  private update(state: AuthState) {
    if (this.closed) return
    this.snapshot = state
    this.publish(state)
  }

  private detach() {
    clearTimeout(this.timer)
    this.pending?.abort()
    this.pending = undefined
    this.active?.access.abort()
    this.active?.owner.abort()
    this.active = undefined
  }

  private lock(issue?: SignInIssue) {
    this.detach()
    this.update({
      status: 'signed-out',
      accounts: this.accounts.profiles.length,
      recent: this.accounts.recent,
      issue,
    })
  }

  // 关闭窗口只结束本进程的授权，显式退出才清理并撤销刷新凭据。
  close() {
    this.closed = true
    this.detach()
  }

  async start() {
    if (this.closed || this.pending || this.active || this.snapshot.status !== 'restoring') return
    const controller = (this.pending = new AbortController())
    let account: Registration | undefined
    try {
      this.accounts = await this.store.load()
      if (controller.signal.aborted) return
      const { profiles, recent } = this.accounts
      account = recent === null ? undefined : profiles[recent]
      if (!account) return this.lock()
      const saved = await this.store.read(account)
      if (controller.signal.aborted) return
      if (!saved) return this.lock()
      if (partition(saved) !== partition(account)) throw new AuthError('identity')
      const identity = await restoreIdentity(saved)
      if (controller.signal.aborted) return
      this.activate(identity, true, controller)
    } catch (error) {
      if (controller.signal.aborted) return
      // 无法解密索引时保留原注册关系，避免临时登录覆盖其他账号。
      this.writable = !!account
      this.lock(this.forget(account) ?? (error instanceof AuthError ? error.issue : 'storage'))
    }
  }

  getState(): AuthState {
    if (this.snapshot.status === 'pending' && Date.now() >= this.deadline) this.lock('timeout')
    if (this.active) this.check(this.active)
    return this.snapshot
  }

  // 所有需要访问本机数据的操作按本次会话重新取分区，禁止界面传入路径或身份。
  requireAccount(sessionId: string) {
    const state = this.getState()
    if (!this.active || state.status !== 'signed-in' || state.sessionId !== sessionId)
      throw new AuthError('expired')
    return { partition: partition(this.active.identity), signal: this.active.access.signal }
  }

  async models(sessionId: string) {
    this.requireAccount(sessionId)
    const active = this.active!
    if (!active.identity.planGranted) throw new ModelError('当前账号未授权使用 ChatGPT 套餐。')
    return (active.readingModels ??= this.readModels(sessionId, active).finally(() => {
      active.readingModels = undefined
    }))
  }

  private async readModels(sessionId: string, active: Active) {
    active.selectable = undefined
    // 恢复出的旧会话只有刷新凭据。目录和身份续期复用同一次轮换，避免消耗两次刷新令牌。
    if (active.refreshing) await active.refreshing
    else if (!active.identity.planAccess || active.identity.planAccess.expiresAt <= Date.now()) {
      if (!active.identity.refreshToken)
        throw new ModelError('请重新登录，以便读取当前账号的模型。')
      if ((active.identity.refreshAfter ?? 0) > Date.now())
        throw new ModelError('暂时无法续期，请稍后刷新模型列表，或重新登录当前账号。')
      active.refreshing = this.renew(active)
      await active.refreshing
    }
    const { signal } = this.requireAccount(sessionId)
    const access = active.identity.planAccess
    if (!active.identity.planGranted) throw new ModelError('当前账号没有套餐授权。')
    if (!access || access.expiresAt <= Date.now())
      throw new ModelError('暂时无法获取模型访问凭据，请稍后重试或重新登录。')
    const items = await this.provider.models(access.token, signal)
    this.requireAccount(sessionId)
    if (
      active.identity.planAccess !== access ||
      !active.identity.planGranted ||
      access.expiresAt <= Date.now()
    )
      throw new ModelError('授权已更新，请刷新模型列表。')
    active.selectable = items
    return items
  }

  requireModel(sessionId: string, slug: string) {
    this.requireAccount(sessionId)
    const active = this.active!
    const model = active.selectable?.find((item) => item.slug === slug)
    if (
      !model ||
      !active.identity.planGranted ||
      (active.identity.planAccess?.expiresAt ?? 0) <= Date.now()
    )
      throw new ModelError('模型不在当前可用列表中，请刷新后重新选择。')
    return model
  }

  cancel() {
    if (this.snapshot.status === 'pending') this.lock('cancelled')
  }

  private forget(account?: Registration): SignInIssue | undefined {
    let issue: SignInIssue | undefined
    try {
      this.store.disableResume()
    } catch {
      issue = 'cleanup'
    }
    try {
      if (account) this.store.clear(account)
    } catch {
      issue = 'cleanup'
    }
    return issue
  }

  async signOut(sessionId: string) {
    const active = this.active
    if (!active || active.id !== sessionId || this.closed) return
    this.detach()
    this.update({ status: 'signing-out' })
    const issue = this.forget(active.identity)
    const revoked = await this.provider.revoke(active.revocable).catch(() => false)
    this.lock(issue ?? (revoked ? undefined : 'revocation'))
  }

  async signIn(account: number | null) {
    if (this.closed || this.getState().status !== 'signed-out') return
    const registration = account === null ? undefined : this.accounts.profiles[account]
    if (account !== null && !registration) return
    // 即使这次只能建立内存会话，下次启动也不能自动恢复到上一个账号。
    if (this.forget()) return this.lock('cleanup')
    const attempt = (this.pending = new AbortController())
    this.deadline = Date.now() + loginWindow
    this.timer = setTimeout(() => this.lock('timeout'), loginWindow)
    this.update({ status: 'pending' })
    const current = () => this.pending === attempt && this.getState().status === 'pending'
    try {
      const identity = await this.provider.login({
        hostId: this.store.hostId(),
        registration,
        signal: attempt.signal,
      })
      if (!current()) return
      if (identity.expiresAt <= Date.now()) throw new AuthError('expired')
      const profiles = [...this.accounts.profiles]
      const { clientId, subject } = identity
      let recent = profiles.findIndex((p) => p.clientId === clientId)
      if (recent < 0) recent = profiles.push({ clientId, subject }) - 1
      if (profiles[recent]?.subject !== subject || (registration && recent !== account))
        throw new AuthError('identity')
      const accounts = { profiles, recent }
      const persistent =
        this.writable &&
        (await this.store.save(accounts, identity, current).catch(() => {
          throw new AuthError('storage')
        }))
      if (attempt.signal.aborted || (!persistent && !current())) return
      this.accounts = accounts
      this.activate(identity, persistent, attempt)
    } catch (error) {
      if (current()) this.lock(error instanceof AuthError ? error.issue : 'unknown')
    }
  }

  private activate(identity: VerifiedIdentity, persistent: boolean, owner: AbortController) {
    clearTimeout(this.timer)
    this.pending = undefined
    const active: Active = {
      identity,
      persistent,
      owner,
      access: new AbortController(),
      revocable: identity,
      id: randomUUID(),
      refreshAt: this.refreshTime(identity),
    }
    this.active = active
    this.check(active)
  }

  private refreshTime(identity: VerifiedIdentity) {
    if (!identity.refreshToken) return Infinity
    const lifetime = identity.expiresAt - identity.verifiedAt
    return Math.max(
      identity.refreshAfter ?? 0,
      identity.expiresAt - Math.min(60_000, lifetime / 10),
    )
  }

  private check(active: Active) {
    if (this.active !== active) return
    clearTimeout(this.timer)
    const { identity } = active
    const now = Date.now()
    const valid = identity.expiresAt > now
    if (!valid) {
      active.access.abort()
      if (!active.refreshing && now < active.refreshAt) return this.lock('expired')
      if (this.snapshot.status !== 'restoring') this.update({ status: 'restoring' })
    } else {
      if (active.access.signal.aborted) {
        active.access = new AbortController()
        active.id = randomUUID()
      }
      if (
        this.snapshot.status !== 'signed-in' ||
        this.snapshot.sessionId !== active.id ||
        this.snapshot.displayName !== identity.displayName ||
        this.snapshot.expiresAt !== identity.expiresAt ||
        this.snapshot.planGranted !== identity.planGranted ||
        this.snapshot.persistent !== active.persistent
      ) {
        this.update({
          status: 'signed-in',
          sessionId: active.id,
          account: this.accounts.recent!,
          displayName: identity.displayName,
          planGranted: identity.planGranted,
          persistent: active.persistent,
          expiresAt: identity.expiresAt,
        })
      }
      const wakeAt = Math.min(identity.expiresAt, active.refreshing ? Infinity : active.refreshAt)
      this.timer = setTimeout(
        () => this.check(active),
        Math.min(2_147_483_647, Math.max(1, wakeAt - now)),
      )
    }
    if (!active.refreshing && now >= active.refreshAt) active.refreshing = this.renew(active)
  }

  private async renew(active: Active) {
    const previous = active.identity
    const signal = active.owner.signal
    const persist = async (next: VerifiedIdentity) => {
      signal.throwIfAborted()
      if (partition(next) !== partition(previous)) throw new AuthError('identity')
      active.revocable = next
      if (active.persistent) {
        const ok = await this.store
          .save(this.accounts, next, () => !signal.aborted)
          .catch(() => false)
        signal.throwIfAborted()
        if (!ok) throw new AuthError('storage')
      }
      if (active.identity.expiresAt <= Date.now()) active.access.abort()
      active.selectable = undefined
      active.identity = next
    }
    try {
      const next = await this.provider.renew(previous, signal, persist)
      if (signal.aborted) return
      if (next !== active.identity) await persist(next)
      if (signal.aborted) return
      // 仅轮换 API 凭据不能延长已验证身份，更不能陷入续期循环。
      const scheduled = this.refreshTime(next)
      active.refreshAt =
        next.expiresAt > previous.expiresAt
          ? Math.max(Date.now() + 1000, scheduled)
          : scheduled > Date.now()
            ? scheduled
            : Infinity
    } catch (error) {
      if (signal.aborted) return
      const issue = error instanceof AuthError ? error.issue : 'network'
      if (issue !== 'network') {
        return this.lock(this.forget(previous) ?? issue)
      }
      if (previous.expiresAt <= Date.now()) return this.lock('network')
      // 提前读取模型遇到断网时保留原定续期；到点失败才改为在过期时重试。
      const retryAt = active.refreshAt > Date.now() ? active.refreshAt : previous.expiresAt
      // 令牌已轮换但新身份还未验签时，服务端可能推迟了下一次可刷新时间。
      active.refreshAt = Math.max(retryAt, active.identity.refreshAfter ?? 0)
    }
    active.refreshing = undefined
    this.check(active)
  }
}

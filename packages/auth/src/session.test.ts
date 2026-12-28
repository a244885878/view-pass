import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthError } from './errors'
import type { VerifiedIdentity } from './identity'
import type { IdentityProvider } from './openai'
import { AuthSession, type RegistrationStore } from './session'

async function fixture() {
  const registration = { clientId: 'oaiapp_test', subject: 'user-a' }
  const identity: VerifiedIdentity = {
    ...registration,
    displayName: '测试用户',
    expiresAt: Date.now() + 60_000,
    verifiedAt: Date.now(),
    planGranted: false,
    idToken: 'synthetic',
    key: { kty: 'RSA' },
  }
  const store = {
    hostId: () => 'host-a',
    load: vi.fn(async () => ({ profiles: [], recent: null })),
    read: vi.fn<RegistrationStore['read']>(),
    save: vi.fn<RegistrationStore['save']>().mockResolvedValue(true),
    disableResume: vi.fn(),
    clear: vi.fn(),
  }
  const provider = {
    login: vi.fn<IdentityProvider['login']>().mockResolvedValue(identity),
    renew: vi.fn<IdentityProvider['renew']>(),
    revoke: vi.fn<IdentityProvider['revoke']>().mockResolvedValue(true),
  }
  const publish = vi.fn()
  const session = new AuthSession(store, provider, publish)
  expect(session.getState().status).toBe('restoring')
  await session.start()
  function current() {
    const state = session.getState()
    if (state.status !== 'signed-in') throw new Error('未登录')
    return state
  }
  return { session, current, provider, identity, publish, store, registration }
}

describe('主进程会话', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })
  it('T37 未授予套餐时可以使用本机分区，不暴露身份凭据', async () => {
    const { session, current, publish } = await fixture()
    expect(session.getState().status).toBe('signed-out')
    expect(() => session.requireAccount('old')).toThrow()
    await session.signIn(null)
    expect(current()).toMatchObject({ planGranted: false, persistent: true, account: 0 })
    expect(session.requireAccount(current().sessionId).signal.aborted).toBe(false)
    expect(JSON.stringify(publish.mock.calls)).not.toMatch(/subject|token|clientId|synthetic/i)
  })
  it('T48 取消、失败、重试成功后忽略第一次回调，重复点击只发起一次', async () => {
    const { session, provider, identity, store, current } = await fixture()
    const old = Promise.withResolvers<VerifiedIdentity>()
    provider.login.mockReturnValueOnce(old.promise).mockRejectedValueOnce(new AuthError('denied'))
    const first = session.signIn(null)
    await session.signIn(null)
    expect(provider.login).toHaveBeenCalledTimes(1)
    session.cancel()
    expect(provider.login.mock.calls[0]![0].signal.aborted).toBe(true)
    await session.signIn(null)
    expect(session.getState()).toMatchObject({ issue: 'denied' })
    await session.signIn(null)
    old.resolve({ ...identity, displayName: '旧账号' })
    await first
    expect(current().displayName).toBe('测试用户')
    expect(store.save).toHaveBeenCalledTimes(1)
  })
  it('超时停止监听，迟到的身份不能创建会话', async () => {
    const { session, provider, identity, store } = await fixture()
    const old = Promise.withResolvers<VerifiedIdentity>()
    provider.login.mockReturnValueOnce(old.promise)
    const attempt = session.signIn(null)
    vi.advanceTimersByTime(600_000)
    expect(provider.login.mock.calls[0]![0].signal.aborted).toBe(true)
    old.resolve({ ...identity, expiresAt: Date.now() + 10000 })
    await attempt
    expect(session.getState()).toMatchObject({ status: 'signed-out', issue: 'timeout' })
    expect(store.save).not.toHaveBeenCalled()
  })
  it('T50 退出立即撤回本机权限，即使远程撤销还未完成', async () => {
    const { session, provider, store, current } = await fixture()
    await session.signIn(null)
    const id = current().sessionId
    const scope = session.requireAccount(id)
    const remote = Promise.withResolvers<boolean>()
    provider.revoke.mockReturnValueOnce(remote.promise)
    const ending = session.signOut(id)
    expect(scope.signal.aborted).toBe(true)
    expect(() => session.requireAccount(id)).toThrow()
    expect(store.clear).toHaveBeenCalledTimes(1)
    expect(session.getState().status).toBe('signing-out')
    remote.resolve(false)
    await ending
    expect(session.getState()).toMatchObject({ status: 'signed-out', issue: 'revocation' })
    expect(vi.getTimerCount()).toBe(0)
  })
  it('本机凭据删除失败时单独取消自动恢复，并明确提示清理风险', async () => {
    const { session, current, store } = await fixture()
    await session.signIn(null)
    store.disableResume.mockClear()
    store.clear.mockImplementationOnce(() => {
      throw new Error('read only')
    })
    await session.signOut(current().sessionId)
    expect(store.disableResume).toHaveBeenCalledTimes(1)
    expect(session.getState()).toMatchObject({ status: 'signed-out', issue: 'cleanup' })
    store.disableResume.mockImplementationOnce(() => {
      throw new Error('read only')
    })
    await session.signIn(null)
    expect(session.getState()).toMatchObject({ status: 'signed-out', issue: 'cleanup' })
  })
  it('加密期间休眠超时，最终提交前再次检查准入条件', async () => {
    const { session, store } = await fixture()
    let committed = false
    store.save.mockImplementationOnce(async (_accounts, _identity, canCommit) => {
      vi.setSystemTime(Date.now() + 600_001)
      committed = canCommit()
      return committed
    })
    await session.signIn(null)
    expect(committed).toBe(false)
    expect(session.getState()).toMatchObject({ status: 'signed-out', issue: 'timeout' })
  })
  it('轮换保存中退出，撤销最新刷新凭据，取消已开始的写入', async () => {
    const { session, provider, identity, current, store } = await fixture()
    provider.login.mockResolvedValueOnce({ ...identity, refreshToken: 'old' })
    await session.signIn(null)
    const pending = Promise.withResolvers<boolean>()
    store.save.mockReturnValueOnce(pending.promise)
    provider.renew.mockImplementationOnce(async (original, _signal, rotated) => {
      const next = { ...original, refreshToken: 'new' }
      await rotated(next)
      return next
    })
    await vi.advanceTimersByTimeAsync(54_000)
    const canCommit = store.save.mock.calls[1]![2]
    expect(canCommit()).toBe(true)
    await session.signOut(current().sessionId)
    expect(provider.revoke).toHaveBeenCalledWith(expect.objectContaining({ refreshToken: 'new' }))
    expect(canCommit()).toBe(false)
    pending.resolve(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(session.getState().status).toBe('signed-out')
  })
  it('T51 同名不同工作区 A→B→A，旧会话及迟到的刷新均无权影响新账号', async () => {
    const { session, provider, store, identity, current, registration } = await fixture()
    const delayed = Promise.withResolvers<VerifiedIdentity>()
    provider.renew.mockReturnValueOnce(delayed.promise)
    provider.login.mockResolvedValueOnce({ ...identity, refreshToken: 'old', planGranted: true })
    await session.signIn(null)
    const a = current()
    const owner = session.requireAccount(a.sessionId)
    vi.advanceTimersByTime(54_000)
    expect(provider.renew).toHaveBeenCalledTimes(1)
    await session.signOut(a.sessionId)
    provider.login.mockResolvedValueOnce({ ...identity, clientId: 'oaiapp_b' })
    await session.signIn(null)
    const b = current()
    expect(b.account).toBe(1)
    expect(session.requireAccount(b.sessionId).partition).not.toBe(owner.partition)
    delayed.resolve({ ...identity, planGranted: true })
    await vi.advanceTimersByTimeAsync(1)
    await session.signOut(a.sessionId)
    expect(current()).toEqual(b)
    expect(b.planGranted).toBe(false)
    expect(store.save).toHaveBeenCalledTimes(2)
    await session.signOut(b.sessionId)
    await session.signIn(0)
    expect(provider.login.mock.calls[2]![0].registration).toEqual(registration)
    expect(session.requireAccount(current().sessionId).partition).toEqual(owner.partition)
    expect(() => session.requireAccount(a.sessionId)).toThrow()
    expect(() => session.requireAccount(b.sessionId)).toThrow()
  })
  it('T52 休眠跨过有效期时立即锁定', async () => {
    const { session } = await fixture()
    await session.signIn(null)
    vi.setSystemTime(Date.now() + 100_000)
    expect(session.getState()).toMatchObject({ status: 'signed-out', issue: 'expired' })
  })
  it('身份到期自动锁定，关闭应用保留可恢复凭据', async () => {
    const { session, store } = await fixture()
    await session.signIn(null)
    vi.advanceTimersByTime(60000)
    expect(session.getState()).toMatchObject({ status: 'signed-out', issue: 'expired' })
    session.close()
    expect(store.clear).not.toHaveBeenCalled()
  })
  it('T52 网络故障不抹掉有效身份，到期重试失败后锁定', async () => {
    const { session, provider, identity, store, current } = await fixture()
    provider.login.mockResolvedValueOnce({ ...identity, refreshToken: 'original' })
    provider.renew.mockRejectedValue(new AuthError('network'))
    await session.signIn(null)
    await vi.advanceTimersByTimeAsync(54_000)
    expect(current().displayName).toBe('测试用户')
    await vi.advanceTimersByTimeAsync(6_000)
    expect(session.getState()).toMatchObject({ status: 'signed-out', issue: 'network' })
    expect(provider.renew).toHaveBeenCalledTimes(2)
    expect(store.clear).not.toHaveBeenCalled()
  })
  it('串行续期期间过期就先遮挡，通过新身份验证才恢复', async () => {
    const { session, identity, provider, current } = await fixture()
    const refresh = Promise.withResolvers<VerifiedIdentity>()
    provider.login.mockResolvedValueOnce({ ...identity, refreshToken: 'original' })
    provider.renew.mockReturnValueOnce(refresh.promise)
    await session.signIn(null)
    const id = current().sessionId
    const scope = session.requireAccount(id)
    vi.advanceTimersByTime(60_000)
    expect(session.getState().status).toBe('restoring')
    expect(scope.signal.aborted).toBe(true)
    expect(() => session.requireAccount(id)).toThrow()
    expect(provider.renew).toHaveBeenCalledTimes(1)
    refresh.resolve({
      ...identity,
      expiresAt: Date.now() + 60_000,
      refreshToken: 'next',
      planGranted: true,
    })
    await vi.advanceTimersByTimeAsync(1)
    expect(current().planGranted).toBe(true)
    expect(current().sessionId).not.toBe(id)
    expect(() => session.requireAccount(id)).toThrow()
    expect(session.requireAccount(current().sessionId).signal.aborted).toBe(false)
  })
  it('撤销确认后不再使用旧凭据', async () => {
    const { session, provider, store, identity } = await fixture()
    provider.login.mockResolvedValueOnce({ ...identity, refreshToken: 'original' })
    provider.renew.mockRejectedValueOnce(new AuthError('expired'))
    await session.signIn(null)
    await vi.advanceTimersByTimeAsync(54_000)
    expect(session.getState()).toMatchObject({ status: 'signed-out', issue: 'expired' })
    expect(store.clear).toHaveBeenCalledTimes(1)
  })
  it('系统保护不可用时只进入内存会话', async () => {
    const { session, current, store } = await fixture()
    store.save.mockResolvedValueOnce(false)
    await session.signIn(null)
    expect(current().persistent).toBe(false)
  })
  it('注册落盘异常不宣称登录成功', async () => {
    const { session, store } = await fixture()
    store.save.mockRejectedValueOnce(new AuthError('storage'))
    await session.signIn(null)
    expect(session.getState()).toMatchObject({ status: 'signed-out', issue: 'storage' })
  })
})

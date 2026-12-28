import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthError } from './errors'
import type { Authenticate, VerifiedIdentity } from './openai'
import { AuthSession, type RegistrationStore } from './session'

function fixture() {
  const registration = { clientId: 'oaiapp_test', subject: 'user-a' }
  const identity = { ...registration, displayName: '测试用户', expiresAt: Date.now() + 60_000 }
  const store = {
    hostId: () => 'host-a',
    hasRegistration: vi.fn(() => false),
    load: vi.fn(async () => registration),
    save: vi.fn<RegistrationStore['save']>(async () => {}),
  }
  const authenticate = vi.fn<Authenticate>().mockResolvedValue(identity)
  const publish = vi.fn()
  const session = new AuthSession(store, authenticate, publish)
  return { session, authenticate, publish, identity, store, registration }
}

describe('主进程会话', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('初始锁定，成功只公布显示名，注销后立即锁定', async () => {
    const { session, store, publish, registration } = fixture()
    expect(session.getState().status).toBe('signed-out')
    await session.signIn()
    expect(publish.mock.calls).toEqual([
      [{ status: 'pending' }],
      [{ status: 'signed-in', displayName: '测试用户' }],
    ])
    expect(store.save).toHaveBeenCalledWith(registration, expect.any(AbortSignal))
    session.signOut()
    expect(session.getState().status).toBe('signed-out')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('T48 重复点击只打开一次，取消、失败、重试成功后忽略旧结果', async () => {
    const { session, authenticate, identity, publish, store } = fixture()
    const old = Promise.withResolvers<VerifiedIdentity>()
    authenticate.mockReturnValueOnce(old.promise).mockRejectedValueOnce(new AuthError('denied'))
    const first = session.signIn()
    await session.signIn()
    expect(authenticate).toHaveBeenCalledTimes(1)
    session.cancel()
    expect(authenticate.mock.calls[0]![0].signal.aborted).toBe(true)
    await session.signIn()
    expect(session.getState()).toMatchObject({ status: 'signed-out', issue: 'denied' })
    await session.signIn()
    old.resolve({ ...identity, displayName: '旧账号' })
    await first
    expect(session.getState()).toEqual({ status: 'signed-in', displayName: '测试用户' })
    expect(store.save).toHaveBeenCalledTimes(1)
    expect(publish.mock.calls.filter(([s]) => s.status === 'signed-in')).toHaveLength(1)
  })

  it('超时会停止监听，迟到的身份不能创建会话', async () => {
    const { session, authenticate, identity, store } = fixture()
    const old = Promise.withResolvers<VerifiedIdentity>()
    authenticate.mockReturnValueOnce(old.promise)
    const attempt = session.signIn()
    vi.advanceTimersByTime(600_000)
    expect(authenticate.mock.calls[0]![0].signal.aborted).toBe(true)
    old.resolve({ ...identity, expiresAt: Date.now() + 9999 })
    await attempt
    expect(session.getState()).toMatchObject({ status: 'signed-out', issue: 'timeout' })
    expect(store.save).not.toHaveBeenCalled()
  })

  it('已验证的身份过期自动锁定', async () => {
    const { session } = fixture()
    await session.signIn()
    vi.advanceTimersByTime(60_000)
    expect(session.getState()).toMatchObject({ status: 'signed-out', issue: 'expired' })
  })

  it('休眠跨过有效期，定时器尚未执行也会锁定', async () => {
    const { session } = fixture()
    await session.signIn()
    vi.setSystemTime(Date.now() + 100_000)
    expect(session.getState()).toMatchObject({ status: 'signed-out', issue: 'expired' })
  })

  it('复用注册关系，不拿上一账号覆盖新账号', async () => {
    const { session, store, authenticate, registration } = fixture()
    store.hasRegistration.mockReturnValue(true)
    await session.signIn()
    expect(authenticate.mock.calls[0]![0].registration).toEqual(registration)
    expect(store.save).not.toHaveBeenCalled()
    session.signOut()
    await session.signIn(true)
    expect(authenticate.mock.calls[1]![0].registration).toBeUndefined()
    expect(store.save).toHaveBeenCalledTimes(1)
  })

  it('系统无法保护注册信息时保持锁定', async () => {
    const { session, store } = fixture()
    store.save.mockRejectedValueOnce(new AuthError('storage'))
    await session.signIn()
    expect(session.getState()).toMatchObject({ status: 'signed-out', issue: 'storage' })
  })
})

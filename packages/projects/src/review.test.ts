import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { Records } from './storage'
import { Projects, Reviews } from './index'
import { commands, type ReviewAction, type Review } from './contracts'

let temp: string
beforeEach(() => {
  temp = mkdtempSync(join(tmpdir(), 'viewpass-review-'))
})
afterEach(() => rmSync(temp, { recursive: true, force: true }))

function setup(account = 'a', prove = async (): Promise<() => void> => () => {}) {
  const dir = join(temp, account)
  const controller = new AbortController()
  const guard = () => controller.signal.throwIfAborted()
  const projects = new Projects(dir, controller.signal, guard)
  const project = projects.example('c'.repeat(64))
  const key = { projectId: project.id, versionId: project.versions[0]!.id }
  const reviews = new Reviews(dir, projects, controller.signal, guard, prove)
  const submit = (r: Review, action: ReviewAction) =>
    reviews.apply(
      commands.review.parse({ ...key, revision: r.revision, currentId: r.currentId, action }),
    )
  const open = () => reviews.open(key)
  return { key, reviews, open, submit, controller, projects }
}
function pass() {
  return { type: 'pass', runId: randomUUID() } as const
}

it('T09 第 8 项后完成模块须手勾，跳过后重启仍是 8/12 且能撤销上一次判断', async () => {
  const { open, submit, reviews, key } = setup()
  let r = await open()
  const first = r.items[0]!
  for (let i = 0; i < 8; i++) r = await submit(r, pass())
  expect(r.completed).toEqual([])
  expect(reviews.progress()[0]).toMatchObject({ passed: 8, total: 12, done: false })
  r = await submit(r, { type: 'complete', group: first.group, checked: true })
  for (let i = 0; i < 4; i++) r = await submit(r, { type: 'skip' })
  expect(r.currentId).toBe(r.items[8]!.id)
  const second = setup()
  expect(second.reviews.progress()[0]).toMatchObject({
    passed: 8,
    total: 12,
    blocked: 0,
    active: true,
    current: '预约试听',
  })
  const resumed = await second.open()
  expect(resumed.currentId).toBe(r.currentId)
  const undo = await second.submit(resumed, { type: 'undo' })
  expect(undo.currentId).toBe(r.items[11]!.id)
  expect(undo.items[11]!.result).toBe('todo')
  expect(undo.completed).toEqual([first.group])
  const saved = JSON.parse(
    readFileSync(join(temp, 'a', 'reviews', key.versionId + '.json'), 'utf8'),
  )
  expect(saved.history).toHaveLength(12)
  expect(saved.history[11].undoneAt).toBeGreaterThan(0)
  await expect(
    second.submit(undo, { type: 'complete', group: '试听预约', checked: true }),
  ).rejects.toThrow(/未通过/)
  expect(setup('b').reviews.progress()).toEqual([])
  await expect(setup('b').reviews.open(key)).rejects.toThrow(/当前账号/)
})

it('跳过、受阻、选项和回退都不计通过，版本和最后打开位置独立', async () => {
  const { reviews, open, projects, submit, key } = setup()
  let r = await open()
  const first = r.currentId
  r = await submit(r, { type: 'block', reason: '样式缺失' })
  const second = r.currentId
  expect(r.items[0]).toMatchObject({ result: 'blocked', reason: '样式缺失' })
  r = await submit(r, { type: 'skip' })
  r = await submit(r, { type: 'select', itemId: first })
  expect(reviews.progress()[0]).toMatchObject({ passed: 0, blocked: 1 })
  r = await submit(r, pass())
  expect(r.currentId).toBe(r.items[2]!.id)
  r = await submit(r, { type: 'undo' })
  expect(r.items[0]).toMatchObject({ result: 'blocked', reason: '样式缺失' })
  await submit(r, { type: 'select', itemId: second })
  const next = projects.example('b'.repeat(64))
  const another = await reviews.open({ ...key, versionId: next.versions[0]!.id })
  expect(another.items.every((i) => i.result === 'todo')).toBe(true)
  expect(reviews.progress()[0]?.id).toBe(another.id)
  r = await open()
  expect(r.currentId).toBe(second)
  await submit(r, { type: 'pause' })
  expect(reviews.progress()[0]).toMatchObject({ id: r.id, active: false, blocked: 1 })
})

it('手动增加入口只重开该模块，其他模块和已通过判断保留，禁止外部网址和重复输入', async () => {
  const { open, submit, reviews } = setup()
  let r = await open()
  for (let i = 0; i < 12; i++) r = await submit(r, pass())
  for (const group of ['课程浏览', '试听预约'])
    r = await submit(r, { type: 'complete', group, checked: true })
  expect(reviews.progress()[0]?.done).toBe(true)
  const add = {
    type: 'add',
    entry: {
      kind: 'drawer',
      name: '章节导航',
      group: '课程浏览',
      route: '/courses/2?panel=guide',
      width: 768,
    },
  } as const
  for (const route of [
    '//other.example',
    '/../secret',
    '/login?access_token=value',
    '/path#token=123',
  ]) {
    await expect(submit(r, { ...add, entry: { ...add.entry, route } })).rejects.toThrow()
  }
  r = await submit(r, add)
  expect(r.completed).toEqual(['试听预约'])
  expect(reviews.progress()[0]).toMatchObject({
    passed: 12,
    total: 13,
    done: false,
    current: '章节导航',
  })
  await expect(submit(r, add)).rejects.toThrow(/已有/)
  r = await submit(r, pass())
  expect(reviews.progress()[0]?.done).toBe(false)
  r = await submit(r, { type: 'complete', group: '课程浏览', checked: true })
  expect(reviews.progress()[0]?.done).toBe(true)
  r = await submit(r, { type: 'reopen' })
  expect(r.completed).toEqual(['试听预约'])
  expect(reviews.progress()[0]).toMatchObject({ passed: 12, total: 13, done: false })
})

it('迟到、重复或验证失败的通过不能覆盖新选择，撤销后不能继续使用旧修订号', async () => {
  const wait = Promise.withResolvers<void>()
  const proof = vi.fn(async () => {
    await wait.promise
    return () => {}
  })
  const { open, submit, reviews } = setup('a', proof)
  const r = await open()
  const pending = submit(r, pass())
  const selected = await submit(r, { type: 'select', itemId: r.items[3]!.id })
  wait.resolve()
  await expect(pending).rejects.toThrow(/记录已更新/)
  expect(reviews.progress()[0]).toMatchObject({ passed: 0, current: '选课问卷' })
  const [a, b] = await Promise.allSettled([submit(selected, pass()), submit(selected, pass())])
  expect([a.status, b.status].sort()).toEqual(['fulfilled', 'rejected'])
  expect(reviews.progress()[0]?.passed).toBe(1)
  const newer = await open()
  await submit(newer, { type: 'undo' })
  await expect(submit(newer, pass())).rejects.toThrow(/已更新/)
  proof.mockResolvedValueOnce(() => {
    throw new Error('已换页')
  })
  await expect(submit(await open(), pass())).rejects.toThrow(/已换页/)
  expect(reviews.progress()[0]).toMatchObject({ passed: 0, current: '选课问卷' })
})

it('退出打断进行中的核对，不保存结论或移动位置，输入不能为空', async () => {
  const { open, controller, submit, reviews } = setup()
  const r = await open()
  const pending = submit(r, pass())
  controller.abort()
  await expect(pending).rejects.toThrow()
  expect(() => reviews.progress()).toThrow()
  const restored = setup()
  expect(restored.reviews.progress()[0]).toMatchObject({ passed: 0, current: '课程目录' })
  expect(() => restored.submit(r, { type: 'block', reason: '  ' })).toThrow()
})

it('写入失败不前进，回执丢失从磁盘核对，不重放本次决定', async () => {
  const { open, key, submit, reviews } = setup()
  const r = await open()
  const write = Records.prototype.write
  const spy = vi.spyOn(Records.prototype, 'write')
  try {
    spy.mockImplementationOnce(() => {
      throw new Error('磁盘空间不足')
    })
    await expect(submit(r, pass())).rejects.toThrow('磁盘空间不足')
    expect(reviews.read(key)).toEqual(r)
    spy.mockImplementationOnce(function (this: Records<{ id: string; revision: number }>, next) {
      write.call(this, next)
      throw new Error('保存未能确认')
    })
    await expect(submit(r, pass())).rejects.toThrow('保存未能确认')
    const fresh = reviews.read(key)
    expect(fresh.currentId).toBe(r.items[1]!.id)
    expect(fresh.items[0]!.result).toBe('passed')
    await expect(submit(r, pass())).rejects.toThrow(/更新/)
    expect(spy).toHaveBeenCalledTimes(2)
  } finally {
    spy.mockRestore()
  }
})

it('修正手录路径不能复用原来的结论，新增至同组末尾', async () => {
  const { open, submit } = setup()
  let r = await open()
  const value = {
    group: '课程浏览',
    kind: 'page',
    width: 0,
    name: '我的学习',
    route: '/courses?saved=1',
  } as const
  await expect(submit(r, { type: 'correct', entry: value })).rejects.toThrow(/手录入口/)
  r = await submit(r, { type: 'add', entry: value })
  const manual = r.currentId
  expect(r.items[8]?.id).toBe(manual)
  r = await submit(r, pass())
  r = await submit(r, { type: 'select', itemId: manual })
  const edit = { type: 'correct', entry: { ...value, route: '/courses/3' } } as const
  await expect(submit(r, edit)).rejects.toThrow(/尚未通过/)
  r = await submit(r, { type: 'reopen' })
  r = await submit(r, edit)
  expect(r.items).toHaveLength(13)
  expect(r.items[8]).toMatchObject({ result: 'todo', route: '/courses/3', id: manual })
  await expect(submit(r, { type: 'undo' })).rejects.toThrow(/没有/)
  expect((await open()).items[8]).toEqual(r.items[8])
})

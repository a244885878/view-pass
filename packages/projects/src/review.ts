import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import {
  reviewSchema,
  type Entry,
  type Input,
  type Review,
  type ReviewItem,
  type ReviewRecord,
  type ReviewSummary,
} from './contracts'
import type { Projects } from './index'
import { ProjectError } from './git'
import { htmlRoutes, routePath } from './site'
import { Records } from './storage'

type Proof = (key: Input<'openReview'>, item: ReviewItem, runId: string) => Promise<() => void>
const stale = '审查记录已更新，请重新载入后核对当前位置。'

function entry(fields: Entry, hint = ''): ReviewItem {
  return { ...fields, id: randomUUID(), hint, result: 'todo', reason: '' }
}

function academy() {
  const items: ReviewItem[] = []
  for (const group of ['课程浏览', '试听预约']) {
    for (const width of [0, 390] as const) {
      const add = (name: string, kind: Entry['kind'], route: string, hint: string) => {
        items.push(
          entry({ name: width ? name + ' · 手机' : name, group, route, kind, width }, hint),
        )
      }
      if (group === '课程浏览') {
        add('课程目录', 'page', '/courses', '检查主图、分类和课程卡片的排列。')
        add('课程详情', 'page', '/courses/1', '检查课程简介、课时和预约按钮。')
        add(
          '课程筛选',
          'drawer',
          '/courses?panel=filter',
          '切换分类和课时，检查选中状态与底部按钮。',
        )
        add('选课问卷', 'drawer', '/courses?panel=guide', '检查长选项的换行与选中状态。')
      } else {
        add('预约试听', 'dialog', '/courses/1?panel=book', '检查预约表单、邮箱和提交按钮。')
        add('取消预约', 'dialog', '/courses/1?panel=cancel', '检查确认文案和两个操作是否容易区分。')
      }
    }
  }
  return items
}

function safeRoute(raw: string) {
  const route = routePath(raw)
  if (
    route.length > 2048 ||
    /(?:[?&#]|^)(?:code|password|token|access_token|id_token|refresh_token|api[_-]?key|secret|authorization|session|session_id)=/i.test(
      decodeURIComponent(route),
    )
  )
    throw new ProjectError('请使用不含登录凭据、密钥或临时授权码的站内路径。')
  return route
}

function summary(r: ReviewRecord): ReviewSummary {
  const passed = r.items.filter((i) => i.result === 'passed').length
  return {
    id: r.id,
    projectId: r.projectId,
    active: r.active,
    updatedAt: r.updatedAt,
    current: r.items.find((i) => i.id === r.currentId)!.name,
    passed,
    total: r.items.length,
    blocked: r.items.filter((i) => i.result === 'blocked').length,
    done:
      passed === r.items.length && r.completed.length === new Set(r.items.map((i) => i.group)).size,
  }
}

function undoable(history: ReviewRecord['history']) {
  return history.findLast((h) => h.undoneAt === undefined && !h.replaced)
}

function view(r: ReviewRecord): Review {
  const { history, ...snapshot } = r
  const event = undoable(history)
  return { ...snapshot, undoLabel: event ? r.items.find((i) => i.id === event.itemId)!.name : '' }
}

// 先走尚未判断的入口，再回到跳过的入口，最后回到受阻项。侧栏位置始终稳定。
function next(items: ReviewItem[], item: ReviewItem) {
  const index = items.indexOf(item)
  const remaining = [...items.slice(index + 1), ...items.slice(0, index)]
  for (const result of ['todo', 'skipped', 'blocked']) {
    const found = remaining.find((i) => i.result === result)
    if (found) return found.id
  }
  return item.id
}

export class Reviews {
  private readonly records: Records<ReviewRecord>
  private last = 0

  constructor(
    directory: string,
    private readonly projects: Projects,
    private readonly signal: AbortSignal,
    private readonly guard: () => void,
    private readonly prove: Proof,
  ) {
    this.records = new Records(join(directory, 'reviews'), reviewSchema, guard)
  }

  progress() {
    const result: ReviewSummary[] = []
    for (const project of this.projects.list()) {
      for (const version of project.versions) {
        const r = this.records.read(version.id)
        if (!r) continue
        if (r.projectId !== project.id || r.sha !== version.sha)
          throw new ProjectError('审查记录和固定版本不一致，请核对本机记录。')
        result.push(summary(r))
        this.last = Math.max(this.last, r.updatedAt)
      }
    }
    return result.sort((a, b) => b.updatedAt - a.updatedAt)
  }

  private save(r: ReviewRecord) {
    this.last = Math.max(Date.now(), this.last + 1, r.updatedAt + 1)
    return view(this.records.write({ ...r, updatedAt: this.last, revision: r.revision + 1 }))
  }

  read(key: Input<'readReview'>) {
    const { version } = this.projects.version(key)
    const r = this.records.read(key.versionId)
    if (!r || r.projectId !== key.projectId || r.sha !== version.sha)
      throw new ProjectError('无法读取此版本的审查记录。')
    return view(r)
  }

  async open(key: Input<'openReview'>) {
    const { project, version } = this.projects.version(key)
    const saved = this.records.read(version.id)
    if (saved) {
      if (saved.projectId !== project.id || saved.sha !== version.sha)
        throw new ProjectError('审查记录与固定版本不一致。')
      return this.save({ ...saved, active: true })
    }
    let items: ReviewItem[]
    if (version.source.kind === 'example') items = academy()
    else {
      const pages = await htmlRoutes(project, version, this.signal)
      this.guard()
      items = (pages.length ? pages : ['/']).map((route) =>
        entry({
          name: route === '/' ? '首页' : decodeURIComponent(route).slice(0, 80).trim(),
          group: '页面审查',
          kind: 'page',
          width: 0,
          route: safeRoute(route),
        }),
      )
    }
    return this.save({
      format: 1,
      id: version.id,
      projectId: project.id,
      sha: version.sha,
      revision: 0,
      updatedAt: 0,
      items,
      currentId: items[0]!.id,
      active: true,
      history: [],
      completed: [],
    })
  }

  async apply(input: Input<'review'>) {
    const { version } = this.projects.version(input)
    const r = this.records.read(input.versionId)
    if (
      !r ||
      !r.active ||
      r.sha !== version.sha ||
      r.projectId !== input.projectId ||
      r.revision !== input.revision ||
      r.currentId !== input.currentId
    )
      throw new ProjectError(stale)
    const { action } = input
    const current = r.items.find((i) => i.id === input.currentId)!
    const reopenGroup = (group: string) => {
      r.completed = r.completed.filter((g) => g !== group)
    }
    switch (action.type) {
      case 'pause':
        r.active = false
        break
      case 'select':
        if (!r.items.some((i) => i.id === action.itemId)) throw new ProjectError('未找到该审查项。')
        r.currentId = action.itemId
        break
      case 'add':
      case 'correct': {
        const editing = action.type === 'correct'
        if (
          editing &&
          (!current.manual || current.result === 'passed' || action.entry.group !== current.group)
        )
          throw new ProjectError('只能修正本模块中尚未通过的手录入口。')
        const item = entry({ ...action.entry, route: safeRoute(action.entry.route) })
        item.manual = true
        if (
          r.items.some(
            (i) =>
              (!editing || i.id !== current.id) &&
              i.group === item.group &&
              (i.name === item.name ||
                (i.route === item.route && i.width === item.width && i.kind === item.kind)),
          )
        )
          throw new ProjectError('本模块已有同名或相同路径、类型和宽度的入口，请核对。')
        if (editing) {
          const { name, group, route, width, kind } = current
          if (
            name === item.name &&
            kind === item.kind &&
            width === item.width &&
            route === item.route
          )
            return view(r)
          item.id = current.id
          for (const event of r.history) {
            if (event.itemId === current.id && !event.replaced)
              event.replaced = { at: Date.now(), entry: { name, group, route, width, kind } }
          }
          r.items[r.items.indexOf(current)] = item
        } else {
          const last = r.items.findLastIndex((i) => i.group === item.group)
          r.items.splice(last < 0 ? r.items.length : last + 1, 0, item)
        }
        reopenGroup(item.group)
        r.currentId = item.id
        break
      }
      case 'complete': {
        const items = r.items.filter((i) => i.group === action.group)
        if (!items.length || items.some((i) => i.result !== 'passed'))
          throw new ProjectError('仍有未通过的项目，暂不能勾选模块完成。')
        reopenGroup(action.group)
        if (action.checked) r.completed.push(action.group)
        break
      }
      case 'undo': {
        const event = undoable(r.history)
        if (!event) throw new ProjectError('还没有可以撤销的判断。')
        const item = r.items.find((i) => i.id === event.itemId)!
        Object.assign(item, event.before)
        event.undoneAt = Date.now()
        r.currentId = item.id
        reopenGroup(item.group)
        break
      }
      default: {
        if (current.result === 'passed' && action.type !== 'reopen')
          throw new ProjectError('本项已通过。如需修改，请先重新打开。')
        if (action.type === 'reopen' && current.result === 'todo')
          throw new ProjectError('本项还没有判断。')
        const result =
          action.type === 'pass'
            ? 'passed'
            : action.type === 'block'
              ? 'blocked'
              : action.type === 'skip'
                ? 'skipped'
                : 'todo'
        const reason = action.type === 'block' ? action.reason : ''
        if (action.type === 'pass') {
          // 等待核对期间可能发生跳转、切换版本、退出或其他写入。提交前再次确认。
          const check = await this.prove(input, current, action.runId)
          this.guard()
          check()
        }
        if (current.result !== result || current.reason !== reason) {
          r.history.push({
            itemId: current.id,
            at: Date.now(),
            before: { result: current.result, reason: current.reason },
            after: { result, reason },
          })
          current.result = result
          current.reason = reason
          reopenGroup(current.group)
        }
        if (action.type !== 'reopen') r.currentId = next(r.items, current)
      }
    }
    return this.save(r)
  }
}

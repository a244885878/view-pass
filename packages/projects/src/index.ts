import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { projectSchema, type Project, type Input } from './contracts'
import { inspectSource, ProjectError, repository, readRef } from './git'
import { Records } from './storage'

export { ProjectError, oneObject } from './git'

// 所选路径只来自系统对话框或此账号的记录。界面只能持有当前尝试的随机编号。
export class Projects {
  private readonly records: Records<Project>
  private selected?: { ticket: string; root: string; project?: Project; inspected: Set<string> }
  private choosing?: string

  constructor(
    directory: string,
    private readonly signal: AbortSignal,
    private readonly guard: () => void,
  ) {
    this.records = new Records(join(directory, 'projects'), projectSchema, guard)
  }

  list() {
    return this.records.all().sort((a, b) => b.updatedAt - a.updatedAt)
  }

  get(id: string) {
    const project = this.records.read(id)
    if (!project) throw new ProjectError('当前账号下未找到该项目。')
    return project
  }

  version({ projectId, versionId }: { projectId: string; versionId: string }) {
    const project = this.get(projectId)
    const version = project.versions.find((v) => v.id === versionId)
    if (!version) throw new ProjectError('当前项目没有这个版本。')
    return { project, version }
  }

  example(digest: string) {
    const previous = this.list().find((p) => p.root === 'viewpass:academy')
    if (previous?.versions[0]?.sha === digest) return previous
    const now = Date.now()
    const name = '森屿学社'
    return this.records.write({
      format: 1,
      id: previous?.id ?? randomUUID(),
      name,
      root: 'viewpass:academy',
      directory: '.',
      revision: (previous?.revision ?? 0) + 1,
      updatedAt: now,
      versions: [
        {
          id: randomUUID(),
          name: '课程与预约',
          note: '内置示例 · 所有操作仅使用本地示例数据',
          source: { kind: 'example', value: 'academy' },
          sha: digest,
          tree: digest,
          subject: '课程目录与课程详情',
          committedAt: now,
          createdAt: now,
          app: {
            name,
            directory: '.',
            framework: 'React + Vite',
            manager: 'pnpm',
            node: '',
            script: null,
          },
        },
        ...(previous?.versions ?? []),
      ],
    })
  }

  async choose({ projectId }: Input<'choose'>, select: () => Promise<string | undefined>) {
    this.guard()
    const ticket = randomUUID()
    this.choosing = ticket
    this.selected = undefined
    const project = projectId ? this.get(projectId) : undefined
    if (project?.root === 'viewpass:academy') throw new ProjectError('示例项目使用内置版本。')
    const path = project?.root ?? (await select())
    this.guard()
    if (!path) return null
    const repo = await repository(path, ticket, this.signal)
    this.guard()
    if (this.choosing !== ticket) throw new ProjectError('项目选择已变更，请重新选择。')
    if (project && project.root !== repo.root)
      throw new ProjectError('仓库路径已变化，请重新选择项目。')
    this.selected = { ticket, root: repo.root, project, inspected: new Set() }
    return repo
  }

  private selection(ticket: string) {
    this.guard()
    if (!this.selected || this.selected.ticket !== ticket)
      throw new ProjectError('本次选择已失效，请重新选择项目。')
    return this.selected
  }

  async inspect({ ticket, source }: Input<'inspect'>) {
    const snapshot = await inspectSource(this.selection(ticket).root, source, this.signal)
    this.selection(ticket).inspected.add(snapshot.sha)
    return snapshot
  }

  // 仅接受本次选择已核对的提交，或当前账号下与界面一致的固定版本。
  versionIdentifier(input: Input<'copyVersionId'>) {
    const matches =
      'ticket' in input
        ? this.selection(input.ticket).inspected.has(input.sha)
        : this.version(input).version.sha === input.sha
    if (!matches) throw new ProjectError('版本标识已变化，请重新核对。')
    return input.sha
  }

  async create(input: Input<'create'>) {
    const { ticket, source, directory, expected } = input
    const { root, project } = this.selection(ticket)
    // 保存已替换文件但回执中断时，用同一次选择的编号找回记录，不重复建版。
    const written = this.list().find((p) => p.versions.some((v) => v.id === ticket))
    if (written) {
      const version = written.versions.find((v) => v.id === ticket)!
      if (
        written.root !== root ||
        written.directory !== directory ||
        version.sha !== expected ||
        version.name !== input.name ||
        version.note !== input.note ||
        version.source.kind !== source.kind ||
        version.source.value !== source.value
      )
        throw new ProjectError('本次操作已有保存记录，请返回列表核对后再创建。')
      this.selected = undefined
      return written
    }
    const { apps, sha, tree, subject, committedAt } = await this.inspect(input)
    if (
      sha !== expected ||
      (source.kind !== 'commit' && (await readRef(root, source.value, this.signal)) !== expected)
    )
      throw new ProjectError('来源指向已变化，请重新核对提交后再创建。')
    const app = apps.find((entry) => entry.directory === directory)
    if (!app || (project && directory !== project.directory))
      throw new ProjectError('此提交不含所选应用，请选择其他版本。')
    this.selection(ticket)
    const old = project
      ? this.get(project.id)
      : this.list().find((p) => p.root === root && p.directory === directory)
    const now = Date.now()
    const value = this.records.write({
      format: 1,
      id: old?.id ?? randomUUID(),
      root,
      directory,
      name: old?.name ?? input.projectName,
      revision: (old?.revision ?? 0) + 1,
      updatedAt: now,
      versions: [
        {
          id: ticket,
          name: input.name,
          note: input.note,
          createdAt: now,
          source,
          app,
          sha,
          tree,
          subject,
          committedAt,
        },
        ...(old?.versions ?? []),
      ],
    })
    this.selected = undefined
    return value
  }

  rename({ projectId, versionId, revision, name, note }: Input<'rename'>) {
    const project = this.get(projectId)
    const version = project.versions.find((v) => v.id === versionId)
    if (!version) throw new ProjectError('未找到该版本记录。')
    return this.records.write({
      ...project,
      updatedAt: Date.now(),
      revision: revision + 1,
      versions: project.versions.map((v) => (v.id === versionId ? { ...v, name, note } : v)),
    })
  }
}

export { AccountPreferences } from './preferences'
export { Reviews } from './review'
export { builtInSite, commitSite, routePath, type Site } from './site'
export { serviceSite, VersionMismatchError } from './service'

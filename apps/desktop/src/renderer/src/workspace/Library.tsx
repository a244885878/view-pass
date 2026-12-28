import { useCallback, useEffect, useMemo, useState } from 'react'
import { Alert, Button, Input } from 'antd'
import {
  Check,
  ChevronRight,
  Folder,
  FolderGit2,
  GitBranch,
  GitCommitHorizontal,
  Pencil,
  Plus,
  Search,
  Tag,
} from 'lucide-react'
import type {
  Project,
  Repository,
  Review,
  ReviewSummary,
  Version,
} from '@viewpass/projects/contracts'
import { art } from '../illustrations'
import { LibrarySkeleton } from '../Loading'
import { EditVersion, Sha, VersionDialog } from './VersionDialog'
import { client, failure, formatDate, sourceLabel } from './client'
import { BookOpen, Play } from 'lucide-react'
import { Studio } from './Studio'
import { useDialog } from './overlays'
import './library.css'

function Cover() {
  return (
    <div className="cover" aria-hidden="true">
      <div className="coverPage">
        <span>
          <i />
          <i />
          <i />
        </span>
        <img alt="" src={art[0]} />
        <div>
          {art.slice(1, 4).map((src) => (
            <img key={src} alt="" src={src} />
          ))}
        </div>
      </div>
      <span className="coverBranch">
        <GitBranch size={17} />
        main
      </span>
      <span className="coverCheck">
        <Check size={19} strokeWidth={2.6} />
      </span>
    </div>
  )
}

type Pending = 'list' | 'add' | 'version' | 'example' | Version
type Dialog = { repo: Repository; project?: Project } | { project: Project; version: Version }
export function Library({ sessionId, obscured }: { sessionId: string; obscured: boolean }) {
  const [opened, setOpened] = useState<{ project: Project; version: Version; initial: Review }>()
  const [progress, setProgress] = useState<ReviewSummary[]>([])
  const api = useMemo(() => client(sessionId), [sessionId])
  const [projects, setProjects] = useState<Project[]>()
  const [selected, select] = useState<string>()
  const { value: dialog, show: setDialog, dismiss, visibility } = useDialog<Dialog>()
  const [pending, setPending] = useState<Pending>()
  const busy = !!pending
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const run = useCallback(async (action: Pending, work: () => Promise<void>) => {
    setError('')
    setPending(action)
    try {
      await work()
    } catch (e) {
      setError(failure(e))
    } finally {
      setPending(undefined)
    }
  }, [])
  const begin = useCallback(
    async (project: Project, version: Version) => {
      const initial = await api('openReview', { projectId: project.id, versionId: version.id })
      select(project.id)
      setOpened({ project, version, initial })
    },
    [api],
  )
  const load = useCallback(
    (restore = false) =>
      run('list', async () => {
        const list = await api('list', {})
        try {
          const stats = await api('progress', {})
          setProgress(stats)
          if (restore && stats[0]) {
            const last = stats[0]
            const project = list.find((p) => p.id === last.projectId)
            const version = project?.versions.find((v) => v.id === last.id)
            if (project && version) {
              select(project.id)
              if (last.active && (await api('preferences', {})).resumeReview)
                await begin(project, version)
            }
          }
        } finally {
          // 恢复审查前不闪过列表。即使进度读取失败，也保留已读到的项目。
          setProjects(list)
        }
      }),
    [api, begin, run],
  )
  useEffect(() => {
    let current = true
    queueMicrotask(() => {
      if (current) void load(true)
    })
    return () => {
      current = false
    }
  }, [load])
  function choose(project?: Project) {
    if (busy || dialog) return
    return run(project ? 'version' : 'add', async () => {
      const repo = await api('choose', { projectId: project?.id })
      if (repo) setDialog({ repo, project })
    })
  }
  const saved = (project: Project) => {
    setProjects((list) => [project, ...(list ?? []).filter((p) => p.id !== project.id)])
    select(project.id)
    setQuery('')
  }
  function openExample() {
    if (busy) return
    return run('example', async () => {
      const project = await api('example', {})
      try {
        await begin(project, project.versions[0]!)
      } finally {
        saved(project)
      }
    })
  }
  const common = {
    api,
    visibility,
    saved: (project: Project) => dismiss(() => saved(project)),
    close: (reload = true) => dismiss(reload ? () => void load() : undefined),
  }
  const project = projects?.find((p) => p.id === selected) ?? projects?.[0]
  const filtered = projects?.filter((p) =>
    (p.name + '\n' + p.root + '\n' + p.directory)
      .toLowerCase()
      .includes(query.toLowerCase().trim()),
  )
  if (opened)
    return (
      <Studio
        api={api}
        {...opened}
        sessionId={sessionId}
        obscured={obscured}
        close={() => {
          setOpened(undefined)
          void load()
        }}
      />
    )
  const example = project?.root === 'viewpass:academy'
  return (
    <section className="library" aria-label="项目工作台">
      {error && (
        <Alert
          className="libraryError"
          showIcon
          type="error"
          title={error}
          action={
            <Button onClick={() => void load()} size="small" disabled={busy}>
              刷新列表
            </Button>
          }
        />
      )}
      {!projects ? (
        !error && <LibrarySkeleton />
      ) : !project ? (
        <div className="welcome">
          <Cover />
          <h1>还没有本地项目</h1>
          <p>选择本机 Git 仓库，固定一个提交，开始第一轮审查。</p>
          <div className="welcomeActions">
            <Button
              type="primary"
              size="large"
              icon={<Plus size={18} />}
              disabled={busy}
              loading={pending === 'add'}
              onClick={() => choose()}
            >
              添加本地项目
            </Button>
            <Button
              size="large"
              icon={<BookOpen size={17} />}
              disabled={busy}
              loading={pending === 'example'}
              onClick={openExample}
            >
              体验示例项目
            </Button>
          </div>
          <p className="privacyHint">项目保存在本机，不会上传代码或修改原仓库。</p>
        </div>
      ) : (
        <div className="libraryBody">
          <nav className="projectNav" aria-label="本地项目">
            <div className="navHeading">
              <h2>本地项目</h2>
              <Button
                type="text"
                aria-label="添加本地项目"
                title="添加本地项目"
                icon={<Plus size={18} />}
                onClick={() => choose()}
                disabled={busy}
                loading={pending === 'add'}
              />
            </div>
            <Input
              prefix={<Search size={15} />}
              aria-label="搜索项目"
              value={query}
              allowClear
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索名称或目录"
            />
            <div className="projectList">
              {filtered?.map((p) => (
                <button
                  key={p.id}
                  className="projectItem"
                  aria-current={p === project}
                  title={p.root}
                  onClick={() => select(p.id)}
                >
                  <Folder size={17} />
                  <span>{p.name}</span>
                  <ChevronRight size={15} />
                </button>
              ))}
              {filtered?.length === 0 && <p>没有匹配的项目</p>}
            </div>
            <Button
              type="text"
              className="tryExample"
              loading={pending === 'example'}
              disabled={busy}
              icon={<BookOpen size={15} />}
              onClick={openExample}
            >
              体验示例项目
            </Button>
          </nav>
          <div className="projectView" key={project.id}>
            <div className="projectTitle">
              <div>
                <h1>{project.name}</h1>
                <p>
                  <FolderGit2 size={15} />
                  <span dir="rtl" title={project.root}>
                    <bdi dir="ltr">
                      {example ? '内置示例项目' : project.root}
                      {project.directory === '.' ? '' : '/' + project.directory}
                    </bdi>
                  </span>
                </p>
              </div>
              {!example && (
                <Button
                  type="primary"
                  icon={<Plus size={16} />}
                  disabled={busy}
                  loading={pending === 'version'}
                  onClick={() => choose(project)}
                >
                  新建版本
                </Button>
              )}
            </div>
            <div className="versionHeading">
              <h2>
                审查版本 <span>{project.versions.length}</span>
              </h2>
              <span>{example ? '示例数据只在本机使用' : '每个版本固定到创建时的提交'}</span>
            </div>
            <ol className="versionList">
              {project.versions.map((v) => {
                const stat = progress.find((s) => s.id === v.id)
                const Icon =
                  v.source.kind === 'commit'
                    ? GitCommitHorizontal
                    : v.source.kind === 'tag'
                      ? Tag
                      : GitBranch
                return (
                  <li key={v.id} className="versionItem">
                    <div className="versionSummary">
                      <div className="versionName">
                        <h3>{v.name}</h3>
                        <Button
                          type="text"
                          size="small"
                          disabled={busy}
                          aria-label={'编辑版本 ' + v.name}
                          icon={<Pencil size={14} />}
                          onClick={() => setDialog({ project, version: v })}
                        />
                      </div>
                      <div className="provenance">
                        <span title={v.source.value}>
                          <Icon size={14} />
                          {sourceLabel(v.source)}
                        </span>
                        {!example && (
                          <Sha
                            api={api}
                            target={{ projectId: project.id, versionId: v.id, sha: v.sha }}
                          />
                        )}
                        <span>{v.app.framework}</span>
                      </div>
                      <p>{v.subject || '无提交说明'}</p>
                      {v.note && <p className="versionNote">{v.note}</p>}
                      {stat && (
                        <div className="reviewSummary">
                          <span className={stat.done ? 'confirmed' : ''}>
                            {stat.done ? '已确认完成' : '已审'} {stat.passed}/{stat.total}
                          </span>
                          {!!stat.blocked && <span>{stat.blocked} 项受阻</span>}
                          <span>
                            {stat.done
                              ? '全部通过'
                              : stat.passed === stat.total
                                ? '待勾选模块'
                                : '上次停在 ' + stat.current}
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="versionInfo">
                      <Button
                        type="primary"
                        ghost
                        icon={<Play size={14} />}
                        disabled={busy}
                        loading={pending === v}
                        onClick={() => void run(v, () => begin(project, v))}
                      >
                        {stat ? (stat.done ? '查看审查' : '继续审查') : '开始审查'}
                      </Button>
                      <time dateTime={new Date(v.createdAt).toISOString()}>
                        创建于 {formatDate(v.createdAt)}
                      </time>
                    </div>
                  </li>
                )
              })}
            </ol>
          </div>
        </div>
      )}
      {dialog &&
        ('repo' in dialog ? (
          <VersionDialog {...common} {...dialog} projects={projects ?? []} />
        ) : (
          <EditVersion {...common} {...dialog} />
        ))}
    </section>
  )
}

import { useEffect, useState, type ReactNode } from 'react'
import { Alert, AutoComplete, Button, Input, Modal, Segmented, Select } from 'antd'
import { Check, Copy, Fingerprint, Folder, GitBranch, GitCommitHorizontal, Tag } from 'lucide-react'
import type {
  Input as ProjectInput,
  Project,
  Repository,
  Snapshot,
  Source,
  Version,
} from '@viewpass/projects/contracts'
import { failure, formatDate, sourceLabel, type Client } from './client'
import { CommitSkeleton } from '../Loading'
import type { Visibility } from './overlays'

interface Common {
  visibility: Visibility
  api: Client
  close: (reload?: boolean) => void
  saved: (project: Project) => void
}

export function Sha({
  api,
  target,
  edit = false,
  example = false,
}: {
  api: Client
  target: ProjectInput<'copyVersionId'>
  edit?: boolean
  example?: boolean
}) {
  const { sha } = target
  const [feedback, show] = useState<{
    sha: string
    status: 'copying' | 'copied' | 'error'
    detail?: string
  }>()
  const current = feedback?.sha === sha ? feedback : undefined
  const copied = current?.status === 'copied'
  const compact = !edit && 'versionId' in target
  const label = example ? '版本标识' : '提交 ID'
  useEffect(() => {
    if (feedback?.status !== 'copied') return
    const timer = setTimeout(() => show(undefined), 1800)
    return () => clearTimeout(timer)
  }, [feedback])

  async function copy() {
    if (current?.status === 'copying') return
    show({ sha, status: 'copying' })
    try {
      await api('copyVersionId', target)
      show({ sha, status: 'copied' })
    } catch (error) {
      show({ sha, status: 'error', detail: failure(error) })
    }
  }

  const action = (
    <Button
      className={compact ? 'shaCompact' : 'copyId'}
      size="small"
      type="text"
      aria-label={'复制完整' + label}
      title={compact ? sha : '复制完整' + label}
      loading={current?.status === 'copying'}
      icon={copied ? <Check size={14} /> : <Copy size={14} />}
      iconPlacement={compact ? 'end' : 'start'}
      onClick={() => void copy()}
    >
      {compact ? (
        <code>{sha.slice(0, 10)}</code>
      ) : (
        <span aria-live="polite">{copied ? '已复制' : '复制'}</span>
      )}
    </Button>
  )
  const value = (
    <code className="idValue" title={sha} tabIndex={0}>
      {sha}
    </code>
  )
  return (
    <>
      {edit ? (
        <div className="versionIdentifier">
          <div className="identifierHeading">
            <span>
              {example ? <Fingerprint size={16} /> : <GitCommitHorizontal size={17} />}
              {label}
            </span>
            {action}
          </div>
          {value}
        </div>
      ) : compact ? (
        action
      ) : (
        <div className="inspectedId">
          {value}
          {action}
        </div>
      )}
      {current?.status === 'error' && (
        <Alert className="copyIssue" type="error" showIcon title={'复制失败，' + current.detail} />
      )}
    </>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="recordField">
      <div>{label}</div>
      {children}
    </div>
  )
}

function VersionFields({
  name,
  note,
  changeName,
  changeNote,
  editing = false,
}: {
  name: string
  note: string
  changeName: (v: string) => void
  changeNote: (v: string) => void
  editing?: boolean
}) {
  const Note = editing ? Input.TextArea : Input
  return (
    <div className="recordFields">
      <Field label="版本名称">
        <Input
          aria-label="版本名称"
          maxLength={80}
          placeholder="如 设计验收"
          value={name}
          onChange={(e) => changeName(e.target.value)}
        />
      </Field>
      <Field label="备注（选填）">
        <Note
          aria-label="版本备注"
          maxLength={500}
          value={note}
          placeholder="本轮需要检查的内容"
          onChange={(e) => changeNote(e.target.value)}
        />
      </Field>
    </div>
  )
}

function useSave({ saved, visibility }: Common) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  function save(run: () => Promise<Project>) {
    if (saving || !visibility.open) return
    setSaving(true)
    setError('')
    run()
      .then(saved)
      .catch((e) => {
        setError(failure(e))
        setSaving(false)
      })
  }
  return { save, saving, error, reset: () => setError('') }
}

export function EditVersion(props: Common & { project: Project; version: Version }) {
  const { api, close, project, version } = props
  const [name, changeName] = useState(version.name)
  const [note, changeNote] = useState(version.note)
  const { save, saving, error } = useSave(props)
  return (
    <Modal
      centered
      {...props.visibility}
      title="编辑版本信息"
      width={580}
      okText="保存"
      cancelText="取消"
      confirmLoading={saving}
      okButtonProps={{ disabled: !name.trim() }}
      onCancel={() => {
        // 未提交的编辑无需重读列表，否则刷新时禁用按钮会打断弹窗的焦点恢复。
        if (!saving) close(!!error)
      }}
      onOk={() =>
        save(() =>
          api('rename', {
            projectId: project.id,
            revision: project.revision,
            versionId: version.id,
            name,
            note,
          }),
        )
      }
    >
      <div className="recordForm editVersion">
        <Sha
          api={api}
          target={{ projectId: project.id, versionId: version.id, sha: version.sha }}
          edit
          example={version.source.kind === 'example'}
        />
        <VersionFields editing {...{ name, changeName, note, changeNote }} />
        {error && <Alert type="error" showIcon title={error} />}
      </div>
    </Modal>
  )
}

const kinds: Array<{ value: Source['kind']; label: string; icon: ReactNode }> = [
  { value: 'branch', label: '分支', icon: <GitBranch size={14} /> },
  { value: 'tag', label: '标签', icon: <Tag size={14} /> },
  { value: 'commit', label: '提交 ID', icon: <GitCommitHorizontal size={16} /> },
]

export function VersionDialog(
  props: Common & { repo: Repository; projects: Project[]; project?: Project },
) {
  const { api, close, repo, project, projects } = props
  const [kind, setKind] = useState<Source['kind']>(repo.branch ? 'branch' : 'commit')
  const [values, setValues] = useState({
    branch: repo.branch ?? repo.branches[0] ?? '',
    tag: repo.tags[0] ?? '',
    commit: repo.head,
  })
  const [name, changeName] = useState('')
  const [note, changeNote] = useState('')
  const [projectName, setProjectName] = useState(project?.name ?? repo.name.slice(0, 80))
  const [path, setPath] = useState(
    project?.directory ?? (repo.selected === '.' ? undefined : repo.selected),
  )
  const [attempt, retry] = useState(0)
  const value = values[kind].trim()
  const lookup = [kind, value, attempt].join('\0')
  const [result, show] = useState<{ key: string; snapshot?: Snapshot; error?: string }>()
  const invalid = kind === 'commit' && !/^[\da-fA-F]{4,64}$/.test(value)
  const { save, saving, error, reset } = useSave(props)

  useEffect(() => {
    if (!props.visibility.open || !value || invalid) return
    let active = true
    const timer = setTimeout(
      () => {
        void api('inspect', { ticket: repo.ticket, source: { kind, value } })
          .then((snapshot) => {
            if (active) show({ key: lookup, snapshot })
          })
          .catch((e) => {
            if (active) show({ key: lookup, error: failure(e) })
          })
      },
      kind === 'commit' ? 240 : 0,
    )
    return () => {
      clearTimeout(timer)
      active = false
    }
  }, [api, repo.ticket, kind, value, lookup, invalid, props.visibility.open])

  const current = result?.key === lookup ? result : undefined
  const snapshot = current?.snapshot
  const apps = snapshot?.apps ?? []
  const app =
    apps.find((a) => a.directory === path) ?? (!project && apps.length === 1 ? apps[0] : undefined)
  const selected =
    project ?? projects.find((p) => p.root === repo.root && p.directory === app?.directory)
  const same = selected?.versions.filter((v) => v.sha === snapshot?.sha) ?? []
  const last = selected?.versions.find((v) => v.source.kind === kind && v.source.value === value)
  const defaultName = 'V' + String((selected?.versions.length ?? 0) + 1).padStart(2, '0')
  const choose = (next: string) => {
    setValues({ ...values, [kind]: next })
    reset()
  }
  const refresh = () => {
    retry((n) => n + 1)
    reset()
  }
  const refs = kind === 'tag' ? repo.tags : repo.branches
  const changes = repo.changes
  function create() {
    if (!snapshot || !app) return
    save(() =>
      api('create', {
        ticket: repo.ticket,
        source: { kind, value },
        directory: app.directory,
        expected: snapshot.sha,
        projectName: selected?.name ?? projectName,
        name: name.trim() || defaultName,
        note,
      }),
    )
  }
  return (
    <Modal
      title={project ? '新建版本' : '添加本地项目'}
      centered
      {...props.visibility}
      width={648}
      okText="创建版本"
      cancelText="取消"
      onCancel={() => {
        if (!saving) close()
      }}
      onOk={create}
      confirmLoading={saving}
      okButtonProps={{ disabled: !app || !snapshot || !(selected?.name ?? projectName).trim() }}
    >
      <div className="recordForm">
        <div className="repoPath" title={repo.root}>
          <Folder size={16} />
          <span dir="rtl">
            <bdi dir="ltr">{repo.root}</bdi>
          </span>
        </div>
        <div className="sourcePicker">
          <Segmented<Source['kind']>
            aria-label="版本来源"
            options={kinds}
            value={kind}
            onChange={(next) => {
              setKind(next)
              reset()
            }}
          />
          {kind === 'commit' ? (
            <AutoComplete
              aria-label="提交 ID"
              allowClear
              value={values.commit}
              onChange={choose}
              placeholder="搜索本地提交摘要或粘贴 SHA"
              onFocus={(e) => (e.target as HTMLInputElement).select()}
              options={repo.commits.map((c) => ({
                value: c.sha,
                label: c.sha.slice(0, 9) + '  ' + c.subject,
              }))}
              showSearch={{
                filterOption: (key, option) =>
                  value === repo.head ||
                  String(option?.label).toLowerCase().includes(key.toLowerCase()) ||
                  String(option?.value).startsWith(key),
              }}
            />
          ) : (
            <Select
              showSearch={{ optionFilterProp: 'label' }}
              aria-label={kind === 'branch' ? '选择分支' : '选择标签'}
              value={value || undefined}
              placeholder={refs.length ? '请选择' : '暂无本地引用'}
              notFoundContent="没有匹配的引用"
              onChange={choose}
              options={refs.map((ref) => ({
                value: ref,
                label: sourceLabel({ kind, value: ref }) + (ref === repo.branch ? ' · 当前' : ''),
              }))}
            />
          )}
        </div>
        <div className="commitReadout">
          {invalid ? (
            <span>请输入至少 4 位十六进制提交 ID。</span>
          ) : !value ? (
            <span>请选择可用的版本来源。</span>
          ) : current?.error ? (
            <div role="alert">
              {current.error}{' '}
              <Button type="link" onClick={refresh}>
                重新读取
              </Button>
            </div>
          ) : snapshot ? (
            <>
              <b>{snapshot.subject || '无提交说明'}</b>
              <Sha api={api} target={{ ticket: repo.ticket, sha: snapshot.sha }} />
              <div>
                {formatDate(snapshot.committedAt)} · {snapshot.files} 个文件
              </div>
              {snapshot.warnings.map((w) => (
                <p key={w}>{w}</p>
              ))}
            </>
          ) : (
            <CommitSkeleton />
          )}
        </div>
        <div className="recordFields">
          <Field label="应用目录">
            <Select
              aria-label="应用目录"
              disabled={!!project || apps.length < 2}
              value={app?.directory}
              options={apps.map((item) => ({
                label: item.directory === '.' ? '仓库根目录' : item.directory,
                value: item.directory,
              }))}
              placeholder={project ? '此提交不含原应用' : '请选择要审查的应用'}
              onChange={setPath}
              showSearch={{ optionFilterProp: 'label' }}
            />
          </Field>
          <Field label="项目名称">
            <Input
              aria-label="项目名称"
              disabled={!!selected}
              maxLength={80}
              value={selected?.name ?? projectName}
              onChange={(e) => setProjectName(e.target.value)}
            />
          </Field>
        </div>
        {app && (
          <p className="stackHint">
            {[
              app.framework,
              app.manager,
              app.node && 'Node ' + app.node,
              app.script && '脚本 ' + app.script,
            ]
              .filter(Boolean)
              .join('  ·  ')}
          </p>
        )}
        <VersionFields {...{ name, changeName, note, changeNote }} />
        <p className="stackHint">
          留空时命名为 {defaultName}。
          {kind !== 'commit' &&
            last &&
            snapshot &&
            last.sha !== snapshot.sha &&
            (kind === 'branch' ? '分支' : '标签') +
              '有更新，原版本仍固定于 ' +
              last.sha.slice(0, 10) +
              '。'}
          {same.length > 0 ? '同一提交已有 ' + same.length + ' 个版本，新版单独记录进度。' : ''}
        </p>
        {changes?.count ? (
          <details className="changeList">
            <summary>工作区有 {changes.count} 处改动，不会带入此版本</summary>
            <ul>
              {changes.files.map((file) => (
                <li key={file}>{file}</li>
              ))}
              {changes.count > changes.files.length && <li>仅显示前 {changes.files.length} 项</li>}
            </ul>
          </details>
        ) : (
          <p className="stackHint">
            {!changes ? '工作区差异未读取。' : ''}只读取本机提交，不切换分支，不执行项目脚本。
          </p>
        )}
        {error && (
          <Alert
            showIcon
            title={error}
            type="error"
            action={
              <Button size="small" onClick={refresh}>
                重新核对
              </Button>
            }
          />
        )}
      </div>
    </Modal>
  )
}

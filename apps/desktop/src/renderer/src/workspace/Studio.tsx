import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Alert, Button, Input, Modal, Segmented } from 'antd'
import {
  ArrowRight,
  Ban,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Folder,
  GitBranch,
  List,
  Monitor,
  Plus,
  RefreshCw,
  CornerDownLeft,
  ShieldCheck,
  SkipForward,
  Smartphone,
  Tablet,
  Undo2,
} from 'lucide-react'
import type { Entry, Review, ReviewAction } from '@viewpass/projects/contracts'
import { failure, sourceLabel } from './client'
import { Canvas, ServiceDialog, usePreview, type Props, type Target } from './PreviewPane'
import { BlockDialog, EntryDialog } from './ReviewDialogs'
import { Directory, Inspector, groupItems } from './ReviewPanels'
import { useDialog, useMenuAction } from './overlays'
import './studio.css'

type Dialog = 'add' | 'correct' | 'block' | 'service' | 'directory' | 'inspector'
const devices = [
  { value: 0 as const, name: '自适应', title: '自适应宽度', Icon: Monitor },
  { value: 768 as const, name: '平板', title: '平板 768 像素', Icon: Tablet },
  { value: 390 as const, name: '手机', title: '手机 390 像素', Icon: Smartphone },
].map(({ value, name, title, Icon }) => ({
  value,
  title: value === 768 ? '平板 · 768 × 1024' : title,
  label: (
    <>
      <Icon size={16} aria-label={title} />
      <span className="deviceName" aria-hidden="true">
        {name}
      </span>
    </>
  ),
}))
const chosen = (r: Review) => r.items.find((i) => i.id === r.currentId)!

export function Studio(props: Props & { initial: Review }) {
  const { api, project, version, initial, obscured, close } = props
  const [record, setRecord] = useState(initial)
  const current = chosen(record)
  const index = record.items.indexOf(current)
  const groups = groupItems(record.items)
  const [device, setDevice] = useState(current.width)
  const [target, navigate] = useState<Target>({ route: current.route })
  const { value: dialog, show, dismiss, visibility, closing } = useDialog<Dialog>()
  const [busy, saving] = useState(false)
  const [issue, warn] = useState('')
  const [uncertain, requireRead] = useState(false)
  const lock = useRef(false)
  const { page, error } = usePreview(props, target)
  const example = version.source.kind === 'example'
  const route = page?.route || target.route
  const [address, setAddress] = useState(route)
  useEffect(() => setAddress(route), [route])
  const visit = (route: string) => navigate({ ...target, route })
  const ready = page?.status === 'ready'
  const elsewhere = route !== current.route || device !== current.width
  const passed = current.result === 'passed'
  const approved =
    ready &&
    page.verified &&
    !elsewhere &&
    address === route &&
    !error &&
    !obscured &&
    !dialog &&
    !uncertain &&
    !busy
  const refresh = () => visit(route)
  useMenuAction(
    'refreshPreview',
    !busy && (ready || error) && address === route ? refresh : undefined,
  )
  const context = document.getElementById('projectContext')
  const key = { projectId: project.id, versionId: version.id }

  function reset(to = current) {
    setAddress(to.route)
    setDevice(to.width)
    visit(to.route)
  }
  function open(next?: Dialog) {
    if (closing || lock.current || (uncertain && next)) return
    if (next) {
      warn('')
      show(next)
    } else {
      dismiss(() => {
        if (!uncertain) warn('')
      })
    }
  }
  async function submit(action: ReviewAction | { type: 'reload' }) {
    if (lock.current || obscured || closing) return
    if (uncertain && action.type !== 'reload') return
    if (action.type === 'select' && action.itemId === current.id) {
      dismiss(() => reset())
      return
    }
    lock.current = true
    saving(true)
    warn('')
    try {
      const value =
        action.type === 'reload'
          ? await api('readReview', key)
          : await api('review', {
              ...key,
              currentId: current.id,
              revision: record.revision,
              action,
            })
      requireRead(false)
      if (!value.active) return dismiss(close)
      if (action.type === 'complete') return setRecord(value)
      dismiss(() => {
        setRecord(value)
        if (
          value.currentId !== current.id ||
          action.type === 'reload' ||
          action.type === 'undo' ||
          action.type === 'correct'
        )
          reset(chosen(value))
      })
    } catch (e) {
      // 文件可能已替换，但保存回执未送达。先核对权威记录，绝不重放判断。
      try {
        if (action.type === 'reload') throw e
        const saved = await api('readReview', key)
        if (!saved.active) return dismiss(close)
        if (saved.revision !== record.revision) {
          dismiss(() => {
            setRecord(saved)
            reset(chosen(saved))
            warn('记录已变化，已重新读取本机进度。请核对当前项。')
          })
        } else warn(failure(e))
      } catch {
        requireRead(true)
        warn('暂时无法确认本机记录。请检查文件和目录权限后重载记录。')
      }
    } finally {
      lock.current = false
      saving(false)
    }
  }
  function toggleService() {
    if (target.service) {
      dismiss(() => {
        navigate({ route: current.route })
        setDevice(current.width)
      })
    } else open('service')
  }
  const common = { record, groups, current, busy: busy || uncertain, submit }
  const directory = (
    <Directory
      {...common}
      add={() => open('add')}
      leave={() => void submit({ type: 'pause' })}
      service={target.service}
      toggleService={example ? undefined : toggleService}
    />
  )
  const inspector = <Inspector {...common} edit={() => open('correct')} />
  const passedCount = record.items.filter((i) => i.result === 'passed').length
  const problem = issue && (
    <Alert
      className="reviewError"
      type="error"
      showIcon
      title={issue}
      action={
        <>
          {uncertain && (
            <Button type="text" size="small" onClick={() => dismiss(close)}>
              返回列表
            </Button>
          )}
          <Button onClick={() => void submit({ type: 'reload' })} size="small" disabled={busy}>
            重载记录
          </Button>
        </>
      }
    />
  )
  const dialogs = {
    visibility,
    error: problem,
    busy: busy || uncertain,
    submit,
    cancel: () => open(),
    change: () => {
      if (!uncertain) warn('')
    },
  }
  function step(delta: number) {
    const item = record.items[index + delta]
    if (item) void submit({ type: 'select', itemId: item.id })
  }
  return (
    <section className="studio" aria-label="版本预览">
      {context &&
        createPortal(
          <>
            <button
              onClick={() => void submit({ type: 'pause' })}
              title={'返回项目列表 · ' + project.name}
              disabled={busy}
            >
              <Folder size={16} />
              <span>{project.name}</span>
            </button>
            <span
              className="headerVersion"
              title={sourceLabel(version.source) + ' · ' + version.sha}
            >
              <GitBranch size={15} />
              <span>{version.name}</span>
              {!example && <code>{version.sha.slice(0, 8)}</code>}
            </span>
          </>,
          context,
        )}
      {directory}
      <section className="stagePane" aria-label="页面审查">
        <div className="pageBar">
          <Button
            className="compactDirectory"
            aria-label="打开审查目录"
            icon={<List size={17} />}
            onClick={() => open('directory')}
          />
          <h2 title={current.name}>{current.name}</h2>
          <form
            className="routeBox"
            onSubmit={(e) => {
              e.preventDefault()
              if (address.trim() && !busy) visit(address.trim())
            }}
          >
            <Input
              aria-label="站内路径"
              placeholder="/ 输入页面路径"
              value={address}
              maxLength={2048}
              onChange={(e) => setAddress(e.target.value)}
            />
            {address !== route ? (
              <Button
                htmlType="submit"
                type="text"
                aria-label="打开路径"
                icon={<ArrowRight size={16} />}
              />
            ) : (
              <Button
                htmlType="button"
                type="text"
                aria-label="刷新预览"
                onClick={refresh}
                icon={<RefreshCw size={15} />}
              />
            )}
          </form>
          <Segmented<Entry['width']>
            aria-label="预览宽度"
            options={devices}
            value={device}
            onChange={setDevice}
          />
          <Button
            className="compactInspector"
            aria-label="打开检查清单"
            icon={<ClipboardList size={16} />}
            onClick={() => open('inspector')}
          >
            {passedCount}/{record.items.length}
          </Button>
        </div>
        <div className="stageMessages">
          {!dialog && problem}
          {ready && page.message && (
            <p className="warningLine" role="status">
              {page.message}
            </p>
          )}
          {(elsewhere || address !== route) && (
            <div className="returnLine">
              <span>已偏离本项，请回到原路径和宽度再判断。</span>
              <Button type="link" icon={<CornerDownLeft size={14} />} onClick={() => reset()}>
                回到本项
              </Button>
              <Button type="link" icon={<Plus size={14} />} onClick={() => open('add')}>
                添加入口
              </Button>
            </div>
          )}
        </div>
        <Canvas
          {...{ api, page, device, error }}
          retry={refresh}
          hidden={obscured || !!dialog}
          info={
            <span
              className={ready && page.verified ? 'origin verifiedPreview' : 'origin'}
              title={target.service || page?.title}
            >
              <ShieldCheck size={14} />
              {example ? '内置示例' : target.service ? '本机服务' : '固定副本'}
            </span>
          }
        />
        <footer
          className="reviewControls"
          role="toolbar"
          aria-label="审查操作"
          onKeyDownCapture={(e) => {
            if (
              (e.key === 'Enter' || e.key === ' ') &&
              (e.repeat || e.nativeEvent.isComposing || e.keyCode === 229)
            )
              e.preventDefault()
          }}
          onClickCapture={(e) => {
            if (e.detail > 1) {
              e.preventDefault()
              e.stopPropagation()
            }
          }}
        >
          <Button
            aria-label="上一项"
            title="上一项"
            icon={<ChevronLeft size={16} />}
            disabled={index === 0}
            onClick={() => step(-1)}
          />
          <Button
            aria-label="下一项"
            title="只前进，不标记通过"
            icon={<ChevronRight size={16} />}
            disabled={index === record.items.length - 1}
            onClick={() => step(1)}
          />
          <Button
            type="text"
            aria-label="跳过"
            disabled={passed}
            icon={<SkipForward size={16} />}
            onClick={() => void submit({ type: 'skip' })}
          >
            跳过
          </Button>
          <Button
            type="text"
            aria-label="受阻"
            disabled={passed}
            icon={<Ban size={16} />}
            onClick={() => open('block')}
          >
            受阻
          </Button>
          <Button
            type="text"
            aria-label="撤销"
            title={record.undoLabel ? '撤销上次判断 · ' + record.undoLabel : '暂无可撤销的判断'}
            disabled={!record.undoLabel}
            icon={<Undo2 size={16} />}
            onClick={() => void submit({ type: 'undo' })}
          >
            撤销
          </Button>
          <span className="controlGap" />
          {passed ? (
            <Button className="primaryDecision" onClick={() => void submit({ type: 'reopen' })}>
              重新审查
            </Button>
          ) : (
            <Button
              className="primaryDecision"
              type="primary"
              disabled={!approved}
              icon={<Check size={17} />}
              onClick={() => {
                if (approved) void submit({ type: 'pass', runId: page.runId })
              }}
            >
              {passedCount === record.items.length - 1 ? '确认通过' : '通过并下一项'}
            </Button>
          )}
        </footer>
      </section>
      {inspector}
      {dialog === 'service' && (
        <ServiceDialog
          visibility={visibility}
          initial={target.service}
          version={version}
          cancel={dialogs.cancel}
          confirm={(service) => dismiss(() => navigate({ service, route: current.route }))}
        />
      )}
      {(dialog === 'add' || dialog === 'correct') && (
        <EntryDialog
          {...dialogs}
          groups={groups.map((g) => g.name)}
          editing={dialog === 'correct'}
          initial={
            dialog === 'correct'
              ? {
                  name: current.name,
                  group: current.group,
                  route: current.route,
                  kind: current.kind,
                  width: current.width,
                }
              : { name: '', group: current.group, route: address, kind: 'page', width: device }
          }
        />
      )}
      {dialog === 'block' && (
        <BlockDialog {...dialogs} name={current.name} initial={current.reason} />
      )}
      {(dialog === 'directory' || dialog === 'inspector') && (
        <Modal
          className="reviewOverlay"
          centered
          {...visibility}
          footer={null}
          onCancel={dialogs.cancel}
          width={420}
        >
          {problem}
          {dialog === 'directory' ? directory : inspector}
        </Modal>
      )}
    </section>
  )
}

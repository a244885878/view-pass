import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Alert, Button, Checkbox, Input, Modal, Segmented, Spin } from 'antd'
import {
  ArrowLeft,
  ArrowRight,
  CircleAlert,
  FileText,
  GitBranch,
  Link2,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Tablet,
} from 'lucide-react'
import type { PreviewState, Project, Version } from '@viewpass/projects/contracts'
import { failure, sourceLabel, type Client } from './client'
import './studio.css'

interface Props {
  api: Client
  sessionId: string
  project: Project
  version: Version
  close: () => void
  obscured: boolean
}
type Target = { route: string; service?: string }
const devices = [
  { value: 0, icon: <Monitor size={16} aria-label="自适应宽度" /> },
  { value: 768, icon: <Tablet size={16} aria-label="平板 768 像素" /> },
  { value: 390, icon: <Smartphone size={16} aria-label="手机 390 像素" /> },
]

function usePreview({ api, sessionId, project, version }: Props, target: Target) {
  const [page, show] = useState<PreviewState>()
  const [error, setError] = useState('')
  useEffect(() => {
    const runId = crypto.randomUUID()
    let active = true
    show(undefined)
    setError('')
    const unsubscribe = window.viewPass.onPreview((owner, state) => {
      if (active && owner === sessionId && state.runId === runId) show(state)
    })
    queueMicrotask(() => {
      if (!active) return
      const service = target.service
        ? { origin: target.service, approved: true as const }
        : undefined
      api('preview', {
        projectId: project.id,
        versionId: version.id,
        runId,
        route: target.route,
        service,
      }).catch((e) => {
        if (active) setError(failure(e))
      })
    })
    return () => {
      active = false
      unsubscribe()
      void api('stop', { runId }).catch(() => {})
    }
  }, [api, sessionId, project.id, version.id, target])
  return { page, error: error || (page?.status === 'error' ? page.message : '') }
}

function Canvas({
  api,
  page,
  device,
  hidden,
  error,
  retry,
}: {
  api: Client
  page?: PreviewState
  device: number
  hidden: boolean
  error: string
  retry: () => void
}) {
  const element = useRef<HTMLDivElement>(null)
  const [dimensions, measure] = useState('')
  const runId = page?.runId
  useLayoutEffect(() => {
    const frame = element.current
    if (!runId || !frame) return
    const send = (
      bounds: { x: number; y: number; width: number; height: number; scale: number } | null,
    ) => {
      void api('frame', { runId, bounds }).catch(() => {})
    }
    function update() {
      const rect = frame!.getBoundingClientRect()
      const width = Math.round(rect.width)
      const height = Math.round(rect.height)
      const scale = device ? Math.max(0.25, Math.min(1, width / device)) : 1
      measure(
        Math.round(width / scale) +
          ' × ' +
          Math.round(height / scale) +
          ' · ' +
          Math.round(scale * 100) +
          '%',
      )
      send(
        hidden || error || !width
          ? null
          : { x: Math.round(rect.x), y: Math.round(rect.y), width, height, scale },
      )
    }
    const observer = new ResizeObserver(update)
    observer.observe(frame)
    window.addEventListener('resize', update)
    update()
    return () => {
      window.removeEventListener('resize', update)
      observer.disconnect()
      send(null)
    }
  }, [api, device, runId, hidden, error])
  return (
    <div className="reviewCanvas">
      <div ref={element} className="viewport" style={{ maxWidth: device || undefined }}>
        {error ? (
          <div className="previewError" role="alert">
            <CircleAlert size={28} />
            <h3>预览受阻</h3>
            <p>{error}</p>
            <Button onClick={retry}>重新加载</Button>
          </div>
        ) : page?.status !== 'ready' ? (
          <Spin aria-label="正在打开预览" />
        ) : null}
      </div>
      <div className="viewportInfo">
        <Monitor size={14} />
        {dimensions}
      </div>
    </div>
  )
}

function ServiceDialog({
  confirm,
  cancel,
  initial,
  version,
}: {
  confirm: (address: string) => void
  cancel: () => void
  initial?: string
  version: Version
}) {
  const [origin, setOrigin] = useState(initial ?? 'http://localhost:5173')
  const [checked, approve] = useState(false)
  return (
    <Modal
      open
      centered
      title="连接本机开发服务"
      okText="核对并连接"
      cancelText="取消"
      onCancel={cancel}
      okButtonProps={{ disabled: !checked || !origin.trim() }}
      onOk={() => confirm(origin.trim())}
    >
      <div className="serviceForm">
        <p>
          只连接你已启动的本机前端。应用会核对进程目录、工作区和提交 {version.sha.slice(0, 10)}
          ，退出时保留该服务。
        </p>
        <label>
          本机地址
          <Input
            aria-label="本机地址"
            value={origin}
            onChange={(e) => {
              setOrigin(e.target.value)
              approve(false)
            }}
          />
        </label>
        <Alert
          type="info"
          showIcon
          title="预览只读取网页和前端资源"
          description="浏览器的业务请求与热更新连接会被阻止。服务未提供提交标识时只能查看，不能记为通过。"
        />
        <Checkbox checked={checked} onChange={(e) => approve(e.target.checked)}>
          我确认此服务由我启动，页面不连接真实业务上游，并允许读取该地址。
        </Checkbox>
      </div>
    </Modal>
  )
}

export function Studio(props: Props) {
  const { api, project, version, obscured, close } = props
  const [device, setDevice] = useState(0)
  const [target, navigate] = useState<Target>({ route: '' })
  const [connecting, connect] = useState(false)
  const { page, error } = usePreview(props, target)
  const example = version.source.kind === 'example'
  const route = page?.route || target.route
  const [address, setAddress] = useState('')
  useEffect(() => setAddress(route), [route])
  const visit = (route: string) => navigate({ ...target, route })
  const retry = () => visit(route)
  const pages = page?.routes ?? []
  const ready = page?.status === 'ready'
  return (
    <section className="studio" aria-label="版本预览">
      <aside className="pageNav">
        <Button
          type="text"
          className="backToLibrary"
          icon={<ArrowLeft size={15} />}
          onClick={close}
        >
          项目列表
        </Button>
        <h2>{project.name}</h2>
        <div className="studioVersion">
          <GitBranch size={14} />
          <span>{version.name}</span>
          {!example && <code title={version.sha}>{version.sha.slice(0, 8)}</code>}
        </div>
        <h3>
          页面入口 <span>{pages.length}</span>
        </h3>
        <div className="pageLinks">
          {pages.map((path, i) => (
            <button key={path} onClick={() => visit(path)} aria-current={path === route}>
              <FileText size={16} />
              <span>{example ? ['课程目录', '课程详情'][i] : decodeURI(path)}</span>
            </button>
          ))}
        </div>
        {!example && (
          <Button
            className="serviceButton"
            type="text"
            icon={<Link2 size={16} />}
            onClick={() => (target.service ? navigate({ route: '' }) : connect(true))}
          >
            {target.service ? '断开并回到固定副本' : '连接本机服务'}
          </Button>
        )}
      </aside>
      <section className="stagePane">
        <div className="pageBar">
          <Button
            className="compactBack"
            type="text"
            icon={<ArrowLeft size={18} />}
            aria-label="返回项目列表"
            onClick={close}
          />
          <form
            className="routeBox"
            onSubmit={(e) => {
              e.preventDefault()
              if (address.trim()) visit(address.trim())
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
                onClick={retry}
                icon={<RefreshCw size={15} />}
              />
            )}
          </form>
          <Segmented aria-label="预览宽度" options={devices} value={device} onChange={setDevice} />
          {!example && (
            <Button
              className="compactService"
              type="text"
              icon={<Link2 size={17} />}
              aria-label={target.service ? '断开服务' : '连接本机服务'}
              onClick={() => (target.service ? navigate({ route: '' }) : connect(true))}
            />
          )}
        </div>
        <Canvas {...{ api, page, device, error, retry }} hidden={obscured || connecting} />
        <footer className="statusBar">
          <span title={target.service} className={ready && page.verified ? 'verifiedPreview' : ''}>
            <ShieldCheck size={16} />
            {example ? '内置示例' : target.service ? '本机服务' : '固定副本'}
          </span>
          <span>
            {ready ? page.message || page.title : error ? '请检查页面和版本' : '正在加载…'}
          </span>
          {!example && <span>{sourceLabel(version.source)}</span>}
        </footer>
      </section>
      {connecting && (
        <ServiceDialog
          initial={target.service}
          version={version}
          cancel={() => connect(false)}
          confirm={(service) => {
            connect(false)
            navigate({ service, route: '/' })
          }}
        />
      )}
    </section>
  )
}

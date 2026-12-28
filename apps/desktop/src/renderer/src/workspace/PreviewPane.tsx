import { useLayoutEffect, useRef, useState } from 'react'
import { Alert, Button, Checkbox, Input, Modal } from 'antd'
import { CircleAlert, Monitor, Smartphone, Tablet } from 'lucide-react'
import type {
  Input as WorkspaceInput,
  PreviewState,
  Project,
  Version,
} from '@viewpass/projects/contracts'
import { PreviewSkeleton } from '../Loading'
import { failure, type Client } from './client'
import { usePreviewLayer, type Visibility } from './overlays'

export interface Props {
  api: Client
  sessionId: string
  project: Project
  version: Version
  close: () => void
  obscured: boolean
}
export type Target = { route: string; service?: string }
export function usePreview({ api, sessionId, project, version }: Props, target: Target) {
  const [page, show] = useState<PreviewState>()
  const [error, setError] = useState('')
  useLayoutEffect(() => {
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

export function Canvas({
  api,
  page,
  device,
  hidden,
  error,
  retry,
  info,
}: {
  api: Client
  page?: PreviewState
  device: 0 | 390 | 768
  hidden: boolean
  error: string
  retry: () => void
  info: React.ReactNode
}) {
  const DeviceIcon = device === 768 ? Tablet : device === 390 ? Smartphone : Monitor
  const element = useRef<HTMLDivElement>(null)
  const [dimensions, measure] = useState('')
  const runId = page?.runId
  const ready = page?.status === 'ready' && !error
  const { live, setLive } = usePreviewLayer()
  const picture = useRef<HTMLImageElement>(null)
  const [still, setStill] = useState<{ runId: string; src: string | null; painted: boolean }>()
  const backdrop = still?.runId === runId ? still : undefined
  const covered = hidden && (!live || !!backdrop?.painted || !ready)

  // 在原生视图仍可见时准备好背景，避免先露出空白的 viewport。
  useLayoutEffect(() => {
    if (!hidden || !ready || backdrop || !runId) return
    let active = true
    void api('backdrop', { runId })
      .catch(() => null)
      .then((src) => {
        if (active) setStill({ runId, src, painted: !src })
      })
    return () => {
      active = false
    }
  }, [api, hidden, ready, backdrop, runId])

  // 解码完成时图片还不一定上屏。让已挂载的图片先经历一次绘制，再交出原生视图。
  useLayoutEffect(() => {
    const image = picture.current
    if (!image || !hidden || !ready || !backdrop || backdrop.painted) return
    let active = true
    let frame: number | undefined
    void image.decode().then(
      () => {
        if (!active) return
        frame = requestAnimationFrame(() => {
          frame = requestAnimationFrame(() => setStill({ ...backdrop, painted: true }))
        })
      },
      () => {
        if (active) setStill({ ...backdrop, src: null, painted: true })
      },
    )
    return () => {
      active = false
      if (frame !== undefined) cancelAnimationFrame(frame)
    }
  }, [hidden, ready, backdrop])

  useLayoutEffect(() => () => setLive(false), [setLive, runId])
  useLayoutEffect(() => {
    const frame = element.current
    if (!runId || !frame) return
    let active = true
    const send = (bounds: WorkspaceInput<'frame'>['bounds']) => {
      setLive(!!bounds && ready && !covered)
      void api('frame', { runId, bounds })
        .catch(() => {})
        .then(() => {
          if (active && !covered) setStill(undefined)
        })
    }
    function update() {
      const rect = frame!.getBoundingClientRect()
      const width = Math.round(rect.width)
      const height = Math.round(rect.height)
      const scale = device && width ? Math.min(1, width / device) : 1
      measure(
        Math.round(width / scale) +
          ' × ' +
          Math.round(height / scale) +
          ' · ' +
          Math.round(scale * 100) +
          '%',
      )
      send(
        error || !width || !height
          ? null
          : { x: Math.round(rect.x), y: Math.round(rect.y), width, height, device, covered },
      )
    }
    const observer = new ResizeObserver(update)
    observer.observe(frame)
    if (frame.parentElement) observer.observe(frame.parentElement)
    window.addEventListener('resize', update)
    update()
    return () => {
      window.removeEventListener('resize', update)
      observer.disconnect()
      active = false
    }
  }, [api, device, runId, covered, ready, error, setLive])
  return (
    <div className="reviewCanvas">
      <div className="viewportSpace">
        <div
          ref={element}
          className="viewport"
          data-device={error ? undefined : device}
          style={{ maxWidth: device || undefined }}
        >
          {error ? (
            <div className="previewError" role="alert">
              <CircleAlert size={28} />
              <h3>预览受阻</h3>
              <p>{error}</p>
              <Button onClick={retry}>重新加载</Button>
            </div>
          ) : !ready || (covered && !backdrop) ? (
            <PreviewSkeleton />
          ) : backdrop?.src ? (
            <img
              ref={picture}
              className="previewBackdrop"
              src={backdrop.src}
              alt=""
              draggable={false}
            />
          ) : covered ? (
            <span className="previewPaused">预览已暂停，关闭浮层后继续</span>
          ) : null}
        </div>
      </div>
      <div className="viewportInfo">
        <DeviceIcon size={14} />
        <span>{dimensions}</span>
        {info}
      </div>
    </div>
  )
}

export function ServiceDialog({
  visibility,
  confirm,
  cancel,
  initial,
  version,
}: {
  visibility: Visibility
  confirm: (address: string) => void
  cancel: () => void
  initial?: string
  version: Version
}) {
  const [origin, setOrigin] = useState(initial ?? 'http://localhost:5173')
  const [checked, approve] = useState(false)
  return (
    <Modal
      {...visibility}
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

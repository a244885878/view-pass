import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useState,
  type PropsWithChildren,
  type Dispatch,
  type SetStateAction,
} from 'react'
import type { MenuAction } from '@viewpass/shared'

// Electron 子视图始终在工作台 DOM 上方。画布完成交接后才能让浮层进场。
const PreviewLayer = createContext<{
  live: boolean
  setLive: (live: boolean) => void
  overlays: number
  setOverlays: Dispatch<SetStateAction<number>>
} | null>(null)

export function PreviewLayerProvider({ children }: PropsWithChildren) {
  const [live, setLive] = useState(false)
  const [overlays, setOverlays] = useState(0)
  return <PreviewLayer value={{ live, setLive, overlays, setOverlays }}>{children}</PreviewLayer>
}

export function usePreviewLayer() {
  const layer = useContext(PreviewLayer)
  if (!layer) throw new Error('工作台缺少浮层上下文')
  return layer
}

// 原生菜单和快捷键共用页面操作。弹窗进出场期间都不允许从菜单穿透到背后的页面。
export function useMenuAction(action: MenuAction, handler?: () => void) {
  const { overlays } = usePreviewLayer()
  const enabled = !overlays && !!handler
  const run = useEffectEvent(() => {
    if (enabled) handler?.()
  })
  useEffect(() => {
    if (enabled) return window.viewPass.onMenu(action, () => run())
  }, [action, enabled])
}

export type Visibility = { open: boolean; afterClose: () => void }

type Dialog<T> = { value: T; closing?: boolean; after?: () => void }

// value 表示占用浮层的整个周期，包含准备背景和离场。open 只控制 Ant Design 动画。
export function useDialog<T>() {
  const { live, setOverlays } = usePreviewLayer()
  const [item, setItem] = useState<Dialog<T>>()
  const present = !!item
  useLayoutEffect(() => {
    if (!present) return
    setOverlays((count) => count + 1)
    return () => setOverlays((count) => count - 1)
  }, [present, setOverlays])

  function dismiss(after?: () => void) {
    if (item?.closing) {
      // 点击气泡外的按钮时，pointerdown 先触发关闭，随后的 click 才指明下一步。
      if (after && !item.after) setItem({ ...item, after })
      return
    }
    if (!item || live) {
      if (item) setItem(undefined)
      after?.()
      return
    }
    setItem({ ...item, closing: true, after })
  }

  function show(value: T) {
    if (!item) return setItem({ value })
    if (item.value !== value) dismiss(() => setItem({ value }))
  }

  function afterClose() {
    setItem(undefined)
    item?.after?.()
  }

  return {
    value: item?.value,
    closing: !!item?.closing,
    show,
    dismiss,
    visibility: { open: !!item && !item.closing && !live, afterClose },
  }
}

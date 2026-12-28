import { createContext, useContext, useState, type PropsWithChildren } from 'react'

// Electron 子视图始终在工作台 DOM 上方。画布完成交接后才能让浮层进场。
const PreviewLayer = createContext<{ live: boolean; setLive: (live: boolean) => void }>({
  live: false,
  setLive: () => {},
})

export function PreviewLayerProvider({ children }: PropsWithChildren) {
  const [live, setLive] = useState(false)
  return <PreviewLayer value={{ live, setLive }}>{children}</PreviewLayer>
}

export function usePreviewLayer() {
  return useContext(PreviewLayer)
}

export type Visibility = { open: boolean; afterClose: () => void }

type Dialog<T> = { value: T; closing?: boolean; after?: () => void }

// value 表示占用浮层的整个周期，包含准备背景和离场。open 只控制 Ant Design 动画。
export function useDialog<T>() {
  const { live } = usePreviewLayer()
  const [item, setItem] = useState<Dialog<T>>()

  function dismiss(after?: () => void) {
    if (item?.closing) return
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

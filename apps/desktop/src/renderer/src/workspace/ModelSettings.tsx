import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Flex, Select } from 'antd'
import { Activity, ArrowUpRight, Check, Copy, Monitor, RefreshCw } from 'lucide-react'
import type { Input, Output } from '@viewpass/projects/contracts'
import { ModelSkeleton } from '../Loading'
import { failure, type Client } from './client'

function message(error: unknown) {
  const detail = failure(error)
  return detail === '此操作不可用。' ? '请重启 ViewPass 以启用模型与用量。' : detail
}

export function ModelSettings({
  api,
  planGranted,
  saving,
  onSaving,
}: {
  api: Client
  planGranted: boolean
  saving: boolean
  onSaving: (busy: boolean) => void
}) {
  const [catalog, setCatalog] = useState<Output['modelCatalog']>()
  const [loading, setLoading] = useState(true)
  const [attempt, retry] = useState(0)
  const [issue, warn] = useState('')
  const writing = useRef(false)

  useEffect(() => {
    // Tabs 首次打开才挂载。只保留最后一次请求的结果，开发模式重复挂载也只发一次。
    let active = true
    setLoading(true)
    warn('')
    queueMicrotask(async () => {
      if (!active) return
      try {
        const result = await api('modelCatalog', {})
        if (active) setCatalog(result)
      } catch (error) {
        if (active) warn(message(error))
      } finally {
        if (active) setLoading(false)
      }
    })
    return () => {
      active = false
    }
  }, [api, attempt, planGranted])

  const selected = catalog?.preference.selected
  const items = planGranted ? (catalog?.items ?? []) : []
  const available = items.find((item) => item.slug === selected?.slug)
  const unavailable = !!selected && !available && planGranted && !catalog?.issue && !issue
  const status =
    issue ||
    (!planGranted
      ? '当前账号未授权使用 ChatGPT 套餐。可重新登录并授权，或继续本机审查。'
      : catalog?.issue ||
        (unavailable
          ? '已保存的模型不在当前可用列表中，请重新选择。'
          : !items.length
            ? '当前工作区暂无可选模型。'
            : ''))

  async function choose(slug: string | null) {
    if (writing.current || !catalog || loading || issue || selected?.slug === slug) return
    writing.current = true
    onSaving(true)
    try {
      const preference = await api('setModel', { revision: catalog.preference.revision, slug })
      setCatalog({ ...catalog, preference })
    } catch (error) {
      warn(message(error) + ' 请刷新模型列表，确认已保存的选择。')
    } finally {
      writing.current = false
      onSaving(false)
    }
  }

  return (
    <section className="preferences models" aria-label="模型与用量设置">
      <div className="modelField" aria-busy={loading}>
        <div className="modelHeading">
          <b>默认模型</b>
          <Flex align="center" gap={4}>
            {selected && (
              <Button
                type="link"
                size="small"
                disabled={loading || !!issue}
                loading={saving}
                onClick={() => void choose(null)}
              >
                清除选择
              </Button>
            )}
            {(planGranted || issue) && (
              <Button
                size="small"
                type="text"
                aria-label="刷新模型列表"
                title="刷新模型列表"
                loading={loading && !!catalog}
                icon={<RefreshCw size={15} />}
                disabled={saving || loading}
                onClick={() => retry((n) => n + 1)}
              >
                刷新
              </Button>
            )}
          </Flex>
        </div>
        {loading && !catalog ? (
          <ModelSkeleton />
        ) : (
          <>
            {items.length > 0 ? (
              <Select
                aria-label="默认模型"
                size="large"
                placeholder="选择可用模型"
                virtual={false}
                disabled={loading || saving || !!issue}
                value={available?.slug}
                onChange={(slug: string) => void choose(slug)}
                options={items.map((item) => ({
                  value: item.slug,
                  label: item.name,
                  title: item.slug,
                }))}
              />
            ) : null}
            {selected && !available && (
              <p className="savedModel">上次选择的模型为 {selected.name}</p>
            )}
            {status && (
              <Alert
                type={issue || (catalog?.issue && planGranted) || unavailable ? 'warning' : 'info'}
                showIcon
                title={status}
              />
            )}
          </>
        )}
        <p>选择仅保存在本机。当前版本不会调用模型或创建对话。</p>
      </div>
      <UsagePanel api={api} />
    </section>
  )
}

type UsageAction = NonNullable<Input<'manageUsage'>['action']>

function UsagePanel({ api }: { api: Client }) {
  const [desktop, setDesktop] = useState(false)
  const [pending, setPending] = useState<UsageAction>()
  const [issue, warn] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let active = true
    void api('hasChatGPTDesktop', {})
      .then((available) => {
        if (active) setDesktop(available)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [api])

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1800)
    return () => clearTimeout(timer)
  }, [copied])

  function action(key: UsageAction) {
    return {
      loading: pending === key,
      disabled: !!pending && pending !== key,
      onClick: async () => {
        if (pending) return
        setPending(key)
        setCopied(false)
        warn('')
        try {
          await api('manageUsage', { action: key })
          if (key === 'copy') setCopied(true)
        } catch (error) {
          warn(message(error))
        } finally {
          setPending(undefined)
        }
      },
    }
  }

  return (
    <div className="preferenceGroup modelUsage">
      <div className="preferenceRow">
        <div>
          <h3>用量与额度</h3>
          <p>在 ChatGPT 的「设置 → 用量」查看额度。请确认账号和工作区与此处一致。</p>
        </div>
        <Button
          {...action('web')}
          title="在系统浏览器打开用量页"
          icon={<ArrowUpRight size={15} />}
          iconPlacement="end"
        >
          查看额度
        </Button>
      </div>
      <Flex align="center" gap={4} wrap className="usageOptions">
        <span>网页打不开？</span>
        {desktop && (
          <Button
            {...action('desktop')}
            type="link"
            size="small"
            icon={<Monitor size={14} />}
            title="打开 ChatGPT 客户端后，选择「设置 → 用量」"
          >
            打开客户端
          </Button>
        )}
        <Button
          {...action('copy')}
          type="link"
          size="small"
          className="usageCopy"
          aria-label="复制用量链接"
          title="复制用量页链接，在其他浏览器或无痕窗口中打开"
          icon={copied ? <Check size={14} /> : <Copy size={14} />}
        >
          <span aria-live="polite">{copied ? '已复制' : '复制用量链接'}</span>
        </Button>
        <Button
          {...action('status')}
          type="link"
          size="small"
          title="查看 OpenAI 服务状态"
          icon={<Activity size={14} />}
        >
          服务状态
        </Button>
      </Flex>
      {issue && <Alert type="error" showIcon title={issue} />}
    </div>
  )
}

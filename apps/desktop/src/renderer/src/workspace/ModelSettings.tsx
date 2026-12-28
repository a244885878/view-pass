import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Flex, Select } from 'antd'
import { ArrowUpRight, RefreshCw } from 'lucide-react'
import type { Output } from '@viewpass/projects/contracts'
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
  const [opening, setOpening] = useState(false)
  const [usageIssue, warnUsage] = useState('')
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

  async function usage() {
    if (opening) return
    warnUsage('')
    setOpening(true)
    try {
      await api('manageUsage', {})
    } catch (error) {
      warnUsage(message(error))
    } finally {
      setOpening(false)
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
      <div className="preferenceGroup modelUsage">
        <div className="preferenceRow">
          <div>
            <h3>用量与额度</h3>
            <p>在 ChatGPT 查看套餐用量和应用限额。请确认浏览器登录的是同一账号和工作区。</p>
          </div>
          <Button
            onClick={() => void usage()}
            loading={opening}
            icon={<ArrowUpRight size={15} />}
            iconPlacement="end"
          >
            查看额度
          </Button>
        </div>
        {usageIssue && <Alert type="error" showIcon title={usageIssue} />}
      </div>
    </section>
  )
}

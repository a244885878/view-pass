import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Button, Modal, Switch, Tabs } from 'antd'
import type { Input, Preferences } from '@viewpass/projects/contracts'
import { version } from '../../../../package.json'
import { SwitchSkeleton } from '../Loading'
import { client, failure } from './client'
import type { Visibility } from './overlays'
import { ModelSettings } from './ModelSettings'
import './settings.css'

export type SettingsTab = 'general' | 'models'

type Field = Input<'setPreference'>['field']
const options: Record<Field, [string, string]> = {
  resumeReview: [
    '自动继续上次审查',
    '重新打开工作台时回到上次审查项。关闭后从项目列表开始，已保存的进度不变。',
  ],
  chatgptHistory: ['ChatGPT 对话记录', '开启后，今后可选择在 ChatGPT 普通对话中继续任务。'],
  codexThreads: [
    'Codex 项目对话',
    '开启后，今后可按本机项目名称和目录匹配或创建项目，并新建任务对话。',
  ],
}

export function SettingsDialog({
  sessionId,
  account,
  initialTab,
  planGranted,
  visibility,
  close,
}: {
  sessionId: string
  account: number
  initialTab: SettingsTab
  planGranted: boolean
  visibility: Visibility
  close: () => void
}) {
  const api = useMemo(() => client(sessionId), [sessionId])
  const [prefs, update] = useState<Preferences>()
  const [issue, warn] = useState('')
  const [tab, setTab] = useState<string>(initialTab)
  const [saving, setSaving] = useState<Field | 'model'>()
  const lock = useRef(false)
  const load = useCallback(async () => {
    warn('')
    try {
      update(await api('preferences', {}))
    } catch (e) {
      update(undefined)
      warn(failure(e))
    }
  }, [api])
  useEffect(() => {
    void load()
  }, [load])
  async function change(field: Field, enabled: boolean) {
    if (!visibility.open || !prefs || lock.current) return
    lock.current = true
    warn('')
    setSaving(field)
    try {
      update(await api('setPreference', { revision: prefs.revision, field, enabled }))
    } catch {
      // 不乐观显示已保存，尤其不能把默认关闭的偏好显示为已开启。
      update(undefined)
      warn('未能确认设置是否保存。请重新读取本机设置。')
    } finally {
      lock.current = false
      setSaving(undefined)
    }
  }
  function option(field: Field) {
    const [name, description] = options[field]
    return (
      <div className="preferenceRow">
        <div>
          <b>{name}</b>
          <p>{description}</p>
        </div>
        {prefs ? (
          <Switch
            aria-label={name}
            disabled={!!saving}
            loading={saving === field}
            checked={prefs[field]}
            onChange={(enabled) => void change(field, enabled)}
          />
        ) : (
          <SwitchSkeleton />
        )}
      </div>
    )
  }

  const general = (
    <section className="preferences" aria-busy={!prefs && !issue} aria-label="设置选项">
      {issue ? (
        <Alert
          type="error"
          showIcon
          title={issue}
          action={
            <Button size="small" onClick={() => void load()}>
              重新读取
            </Button>
          }
        />
      ) : (
        <>
          {option('resumeReview')}
          <div className="preferenceGroup">
            <h3>对话记录偏好</h3>
            <p>
              本版只保存偏好，不调用
              AI，不创建对话。后续功能可用时，发送前仍需你确认项目、页面和材料。
            </p>
          </div>
          {option('chatgptHistory')}
          {option('codexThreads')}
        </>
      )}
    </section>
  )
  return (
    <Modal
      title="设置"
      {...visibility}
      centered
      width={530}
      footer={null}
      onCancel={() => {
        if (!lock.current) close()
      }}
    >
      <p className="settingsInfo">
        ViewPass v{version} · 本机账号 {account + 1} · 更改自动保存在本机
      </p>
      <Tabs
        activeKey={tab}
        onChange={(key) => {
          if (!lock.current) setTab(key)
        }}
        items={[
          { key: 'general', label: '常规', children: general },
          {
            key: 'models',
            label: '模型与用量',
            children: (
              <ModelSettings
                api={api}
                planGranted={planGranted}
                saving={saving === 'model'}
                onSaving={(busy) => {
                  lock.current = busy
                  setSaving(busy ? 'model' : undefined)
                }}
              />
            ),
          },
        ]}
      />
    </Modal>
  )
}

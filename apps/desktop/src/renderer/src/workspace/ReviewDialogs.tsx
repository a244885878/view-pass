import { useState } from 'react'
import { AutoComplete, Input, Modal, Segmented } from 'antd'
import type { Entry, ReviewAction } from '@viewpass/projects/contracts'
import type { Visibility } from './overlays'

interface DialogProps {
  visibility: Visibility
  error: React.ReactNode
  change: () => void
  busy: boolean
  cancel: () => void
  submit: (action: ReviewAction) => void
}

export function EntryDialog({
  visibility,
  groups,
  editing,
  change: clearError,
  initial,
  submit,
  error,
  busy,
  cancel,
}: { groups: string[]; initial: Entry; editing: boolean } & DialogProps) {
  const [form, setForm] = useState(initial)
  const change = (fields: Partial<Entry>) => {
    clearError()
    setForm({ ...form, ...fields })
  }
  const valid = form.name.trim() && form.group.trim() && /^\/(?!\/)/.test(form.route.trim())
  return (
    <Modal
      {...visibility}
      centered
      title={editing ? '修正审查入口' : '添加审查入口'}
      okText={editing ? '保存并打开' : '添加并打开'}
      cancelText="取消"
      onCancel={cancel}
      onOk={() => submit({ type: editing ? 'correct' : 'add', entry: form })}
      okButtonProps={{ disabled: !valid, 'aria-label': editing ? '保存并打开' : '添加并打开' }}
      confirmLoading={busy}
    >
      <div className="entryFields">
        <label>
          所属模块
          <AutoComplete
            aria-label="所属模块"
            disabled={editing}
            placeholder="选择或输入新模块"
            maxLength={80}
            value={form.group}
            onChange={(group) => change({ group })}
            options={groups.map((value) => ({ value }))}
          />
        </label>
        <label>
          入口名称
          <Input
            aria-label="入口名称"
            maxLength={80}
            value={form.name}
            onChange={(e) => change({ name: e.target.value })}
            placeholder="例如 课程详情"
          />
        </label>
        <label>
          站内路径
          <Input
            aria-label="入口路径"
            maxLength={2048}
            value={form.route}
            onChange={(e) => change({ route: e.target.value })}
            placeholder="/courses/1"
          />
        </label>
        <p>只记录能直接打开的站内路径。请勿填写密钥、登录凭据或个人信息。</p>
        <div>
          入口类型
          <Segmented<Entry['kind']>
            block
            aria-label="入口类型"
            value={form.kind}
            onChange={(kind) => change({ kind })}
            options={[
              { value: 'page', label: '页面' },
              { value: 'drawer', label: '抽屉' },
              { value: 'dialog', label: '弹窗' },
            ]}
          />
        </div>
        <div>
          检查宽度
          <Segmented<Entry['width']>
            block
            aria-label="检查宽度"
            value={form.width}
            onChange={(width) => change({ width })}
            options={[
              { value: 0, label: '自适应' },
              { value: 768, label: '平板 768' },
              { value: 390, label: '手机 390' },
            ]}
          />
        </div>
        {editing && <p>保存改动后，本项将恢复为待审。</p>}
        {error}
      </div>
    </Modal>
  )
}

export function BlockDialog({
  visibility,
  name,
  change,
  initial,
  submit,
  error,
  busy,
  cancel,
}: { name: string; initial: string } & DialogProps) {
  const [reason, update] = useState(initial)
  return (
    <Modal
      {...visibility}
      centered
      title="标记为受阻"
      okText="保存并下一项"
      cancelText="取消"
      onCancel={cancel}
      onOk={() => submit({ type: 'block', reason })}
      okButtonProps={{ disabled: !reason.trim(), 'aria-label': '保存并下一项' }}
      confirmLoading={busy}
    >
      <div className="entryFields">
        <strong>{name}</strong>
        <label>
          受阻原因
          <Input.TextArea
            aria-label="受阻原因"
            rows={4}
            placeholder="例如 页面未加载，无法检查预约表单"
            autoFocus
            maxLength={500}
            value={reason}
            onChange={(e) => {
              change()
              update(e.target.value)
            }}
          />
        </label>
        <p>本项保留在清单中，不计入已审。恢复后可重新判断。</p>
        {error}
      </div>
    </Modal>
  )
}

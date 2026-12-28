import { useEffect, useState, useRef } from 'react'
import { Button, Checkbox, Input } from 'antd'
import {
  AppWindow,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  FileText,
  Layers,
  Link2,
  PanelRight,
  Plus,
  Search,
  SkipForward,
} from 'lucide-react'
import type { Review, ReviewItem, ReviewAction } from '@viewpass/projects/contracts'

const icon = { page: FileText, dialog: AppWindow, drawer: PanelRight }
const resultIcon = {
  todo: CircleDashed,
  passed: CircleCheck,
  blocked: CircleAlert,
  skipped: SkipForward,
}
const status = { todo: '待审', passed: '已通过', blocked: '受阻', skipped: '已跳过' }
export const kindLabel = { page: '页面', drawer: '抽屉', dialog: '弹窗' }
export const widthLabel = (width: number) =>
  width === 0 ? '自适应' : width === 390 ? '手机 390 px' : '平板 768 px'
type Group = { name: string; items: ReviewItem[]; passed: number }
export function groupItems(items: ReviewItem[]): Group[] {
  const groups = new Map<string, Group>()
  for (const item of items) {
    const group = groups.get(item.group) ?? { name: item.group, items: [], passed: 0 }
    group.items.push(item)
    if (item.result === 'passed') group.passed++
    groups.set(item.group, group)
  }
  return [...groups.values()]
}

interface PanelProps {
  record: Review
  groups: Group[]
  current: ReviewItem
  busy: boolean
  submit: (action: ReviewAction) => void
}

interface DirectoryProps extends PanelProps {
  add: () => void
  leave: () => void
  service?: string
  toggleService?: () => void
}

export function Directory({
  record,
  groups,
  current,
  busy,
  submit,
  add,
  leave,
  service,
  toggleService,
}: DirectoryProps) {
  const [search, find] = useState('')
  const [collapsed, setCollapsed] = useState<string[]>([])
  const needle = search.trim().toLowerCase()
  const row = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    setCollapsed((prev) => prev.filter((group) => group !== current.group))
    find('')
  }, [current.id, current.group])
  useEffect(() => {
    row.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [current.id, search])
  const filtered = groups
    .map((g) => ({
      ...g,
      items: g.items.filter((i) =>
        (g.name + ' ' + i.name + ' ' + i.route + ' ' + status[i.result])
          .toLowerCase()
          .includes(needle),
      ),
    }))
    .filter((g) => g.items.length)
  return (
    <nav className="reviewDirectory" aria-label="审查目录">
      <div className="directoryTitle">
        <h2>审查目录</h2>
        <Button
          type="text"
          size="small"
          icon={<Plus size={17} />}
          onClick={add}
          disabled={busy}
          aria-label="添加入口"
          title="添加入口"
        />
      </div>
      <Input
        aria-label="搜索审查项"
        prefix={<Search size={15} />}
        allowClear
        value={search}
        placeholder="搜索名称、路径或状态"
        onChange={(e) => find(e.target.value)}
      />
      <div className="directoryScroll">
        {filtered.map(({ name, items }) => {
          const group = groups.find((g) => g.name === name)!
          const closed = !needle && collapsed.includes(name)
          return (
            <div key={name} className="directoryGroup">
              <button
                className="groupHeading"
                aria-expanded={!closed}
                onClick={() =>
                  setCollapsed(closed ? collapsed.filter((v) => v !== name) : [...collapsed, name])
                }
              >
                {record.completed.includes(name) ? (
                  <CircleCheck className="review-passed" size={16} />
                ) : (
                  <Layers size={16} />
                )}
                <b title={name}>{name}</b>
                <small>
                  {group.passed} / {group.items.length}
                </small>
                {closed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
              </button>
              {!closed &&
                items.map((item) => {
                  const Icon = icon[item.kind]
                  const State = resultIcon[item.result]
                  const selected = item.id === record.currentId
                  return (
                    <button
                      key={item.id}
                      ref={selected ? row : null}
                      className="entryLink"
                      aria-current={selected}
                      aria-label={item.name}
                      title={[
                        item.name,
                        item.route,
                        widthLabel(item.width),
                        status[item.result],
                        item.reason,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      disabled={busy}
                      onClick={() => submit({ type: 'select', itemId: item.id })}
                    >
                      <Icon size={15} />
                      <span>{item.name}</span>
                      <State
                        size={14}
                        className={'review-' + item.result}
                        aria-label={status[item.result]}
                      />
                    </button>
                  )
                })}
            </div>
          )
        })}
        {!filtered.length && <p>没有匹配的审查项</p>}
      </div>
      <div className="directoryFooter">
        {toggleService && (
          <Button
            type="text"
            disabled={busy}
            title={service}
            onClick={toggleService}
            icon={<Link2 size={16} />}
          >
            {service ? '断开并回到固定副本' : '连接本机服务'}
          </Button>
        )}
        <Button type="text" disabled={busy} onClick={leave} icon={<ArrowLeft size={16} />}>
          项目列表
        </Button>
      </div>
    </nav>
  )
}

export function Inspector({
  record,
  groups,
  current,
  busy,
  submit,
  edit,
}: PanelProps & { edit: () => void }) {
  const passed = record.items.filter((i) => i.result === 'passed').length
  const blocked = record.items.filter((i) => i.result === 'blocked')
  const skipped = record.items.filter((i) => i.result === 'skipped')
  const done = groups.length === record.completed.length
  const pending = record.items.length - passed
  const State = resultIcon[current.result]
  return (
    <aside className="reviewInspector" aria-label="检查清单">
      <div className="inspectorHeading">
        <h2>检查清单</h2>
        <span>共 {record.items.length} 项</span>
      </div>
      <section className="progressSection" aria-live="polite">
        <div className="progressCount">
          <b>
            {done ? '全部完成' : '已审'} {passed}/{record.items.length}
          </b>
          <span>剩余 {pending} 项</span>
        </div>
        <div
          className="progressLine"
          role="progressbar"
          aria-label="已审进度"
          aria-valuenow={passed}
          aria-valuemax={record.items.length}
        >
          <i
            className={done ? 'done' : ''}
            style={{ width: (passed / record.items.length) * 100 + '%' }}
          />
        </div>
        <div className="resultTotals">
          <div>
            <b>{passed}</b>通过
          </div>
          <button
            disabled={!skipped.length || busy}
            onClick={() => submit({ type: 'select', itemId: skipped[0]!.id })}
            aria-label="定位跳过项"
            title="跳到已跳过项"
          >
            <b>{skipped.length}</b>跳过
          </button>
          <button
            disabled={!blocked.length || busy}
            onClick={() => submit({ type: 'select', itemId: blocked[0]!.id })}
            aria-label="定位受阻项"
            title="跳到受阻项"
          >
            <b>{blocked.length}</b>受阻
          </button>
        </div>
      </section>
      <div className="inspectorBody">
        <section className="itemReadout">
          <div className="itemState">
            <b>当前项</b>
            <span className={'review-' + current.result}>
              <State size={14} />
              {status[current.result]}
            </span>
          </div>
          <h3>{current.name}</h3>
          <p>
            {kindLabel[current.kind]} · {widthLabel(current.width)}
          </p>
          {current.hint && <p className="itemHint">{current.hint}</p>}
          {current.reason && <p className="itemReason">{current.reason}</p>}
          {current.manual && current.result !== 'passed' && (
            <Button type="link" size="small" disabled={busy} onClick={edit}>
              修正入口
            </Button>
          )}
          {current.result !== 'todo' && (
            <Button
              type="link"
              size="small"
              disabled={busy}
              onClick={() => submit({ type: 'reopen' })}
            >
              重新审查本项
            </Button>
          )}
        </section>
      </div>
      <section className="moduleChecklist">
        <div>
          <b>确认模块完成</b>
          <small>
            {record.completed.length} / {groups.length}
          </small>
        </div>
        <div className="moduleRows">
          {groups.map((g) => {
            const checked = record.completed.includes(g.name)
            return (
              <div
                key={g.name}
                className={'checkModule' + (checked ? ' confirmed' : '')}
                title={g.name}
              >
                <Checkbox
                  aria-label={'确认完成 ' + g.name}
                  checked={checked}
                  disabled={busy || g.passed < g.items.length}
                  onChange={(e) =>
                    submit({ type: 'complete', group: g.name, checked: e.target.checked })
                  }
                >
                  {g.name}
                </Checkbox>
                {checked ? (
                  <Check size={15} />
                ) : (
                  <small>
                    {g.passed} / {g.items.length}
                  </small>
                )}
              </div>
            )
          })}
        </div>
        <p>
          {done
            ? '已审完，全部通过'
            : pending
              ? '全部通过后，手动勾选对应模块。'
              : '所有项目已通过，请勾选模块。'}
        </p>
      </section>
    </aside>
  )
}

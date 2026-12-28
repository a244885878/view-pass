import type { Command, Input, Output, Source } from '@viewpass/projects/contracts'
import { useSession } from '../session'

export function client(sessionId: string) {
  return async <K extends Command>(key: K, input: Input<K>): Promise<Output[K]> => {
    const reply = await window.viewPass.workspace(sessionId, key, input)
    const view = useSession.getState().view
    if (view.status !== 'signed-in' || view.sessionId !== sessionId)
      throw new Error('当前会话已结束。')
    if (!reply.ok) throw new Error(reply.message)
    return reply.value
  }
}

export type Client = ReturnType<typeof client>

export function sourceLabel(source: Source | { kind: 'example'; value: 'academy' }) {
  if (source.kind === 'example') return '内置示例'
  if (source.kind === 'commit') return '指定提交'
  return source.value.replace(/^refs\/(heads|tags|remotes)\//, '')
}

export const formatDate = (time: number) =>
  new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(time)

export const failure = (error: unknown) =>
  error instanceof Error && !error.message.includes('IPC')
    ? error.message
    : '请重新载入工作台后再试。'

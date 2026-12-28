import { join } from 'node:path'
import { preferencesSchema, type Input, type Preferences } from './contracts'
import { Records } from './storage'

// 会话资料目录由主进程决定。只保存用户的选择，不授予发送材料或创建外部对话的权限。
export class AccountPreferences {
  private readonly records: Records<Preferences & { id: 'preferences'; format: 1 }>
  constructor(directory: string, guard: () => void) {
    this.records = new Records(join(directory, 'settings'), preferencesSchema, guard)
  }
  read(): Preferences {
    const current = this.records.read('preferences')
    if (!current)
      return { revision: 0, resumeReview: true, chatgptHistory: false, codexThreads: false }
    const { revision, resumeReview, chatgptHistory, codexThreads } = current
    return { revision, resumeReview, chatgptHistory, codexThreads }
  }
  set({ field, enabled, revision }: Input<'setPreference'>) {
    const next = { ...this.read(), [field]: enabled, revision: revision + 1 }
    this.records.write({ format: 1, id: 'preferences', ...next })
    return next
  }
}

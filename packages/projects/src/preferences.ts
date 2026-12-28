import { join } from 'node:path'
import {
  modelPreferenceSchema,
  type ModelPreference,
  preferencesSchema,
  type Input,
  type Preferences,
} from './contracts'
import { Records } from './storage'

// 会话资料目录由主进程决定。只保存用户的选择，不授予发送材料或创建外部对话的权限。
export class AccountPreferences {
  private readonly records: Records<Preferences & { id: 'preferences'; format: 1 }>
  // 单独保存，旧版的严格设置格式仍然可读，两组偏好也各自检查修订号。
  private readonly models: Records<ModelPreference & { id: 'model'; format: 1 }>
  constructor(directory: string, guard: () => void) {
    this.models = new Records(join(directory, 'settings'), modelPreferenceSchema, guard)
    this.records = new Records(join(directory, 'settings'), preferencesSchema, guard)
  }
  readModel(): ModelPreference {
    const saved = this.models.read('model')
    return saved
      ? { revision: saved.revision, selected: saved.selected }
      : { revision: 0, selected: null }
  }
  setModel(revision: number, selected: ModelPreference['selected']): ModelPreference {
    const saved = this.models.write({ format: 1, id: 'model', revision: revision + 1, selected })
    return { revision: saved.revision, selected: saved.selected }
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

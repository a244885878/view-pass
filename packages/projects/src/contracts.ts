import { z } from 'zod'

const id = z.uuid()
const sha = z.string().regex(/^(?:[\da-f]{40}|[\da-f]{64})$/)
const label = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[^\p{Cc}]*$/u)
const memo = z.string().trim().max(500)
const path = z
  .string()
  .min(1)
  .max(4096)
  .refine((value) => !value.includes('\0'))
const directory = path.refine(
  (value) =>
    value === '.' ||
    (!value.includes('\\') && value.split('/').every((s) => s && s !== '.' && s !== '..')),
)

export const sourceSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('commit'), value: z.string().regex(/^[\da-fA-F]{4,64}$/) }),
  z.strictObject({
    kind: z.literal('branch'),
    value: z
      .string()
      .max(1024)
      .regex(/^refs\/(?:heads|remotes)\/[^\s\0]+$/),
  }),
  z.strictObject({
    kind: z.literal('tag'),
    value: z
      .string()
      .max(1024)
      .regex(/^refs\/tags\/[^\s\0]+$/),
  }),
])
export type Source = z.infer<typeof sourceSchema>

const commitSchema = z.strictObject({
  sha,
  tree: sha,
  subject: z.string().max(500),
  committedAt: z.number().int(),
})
export type Commit = z.infer<typeof commitSchema>
const appSchema = z.strictObject({
  directory,
  name: z.string().max(160),
  framework: z.string().max(90),
  manager: z.string().max(100),
  node: z.string().max(100),
  script: z.enum(['dev', 'start']).nullable(),
})
export type Application = z.infer<typeof appSchema>
const versionSchema = commitSchema.extend({
  id,
  name: label,
  note: memo,
  createdAt: z.number().int(),
  source: z.union([
    sourceSchema,
    z.strictObject({ kind: z.literal('example'), value: z.literal('academy') }),
  ]),
  app: appSchema,
})
export type Version = z.infer<typeof versionSchema>
export const projectSchema = z
  .strictObject({
    format: z.literal(1),
    revision: z.number().int().positive(),
    id,
    root: path,
    directory,
    name: label,
    updatedAt: z.number().int(),
    versions: z.array(versionSchema).min(1),
  })
  .refine(
    (p) =>
      p.versions.every((v) => v.app.directory === p.directory) &&
      new Set(p.versions.map((v) => v.id)).size === p.versions.length,
  )
export type Project = z.infer<typeof projectSchema>

export interface Repository {
  ticket: string
  root: string
  selected: string
  name: string
  head: string
  branch: string | null
  changes: { count: number; files: string[] } | null
  branches: string[]
  tags: string[]
  commits: Commit[]
}
export interface Snapshot extends Commit {
  apps: Application[]
  files: number
  warnings: string[]
}

export type PageSource = 'commit' | 'example' | 'service'
export type PreviewState = {
  runId: string
  status: 'loading' | 'ready' | 'error'
  source: PageSource
  route: string
  routes: string[]
  title: string
  verified: boolean
  message: string
}
export type PreviewListener = (sessionId: string, state: PreviewState) => void
const position = z.int().min(0).max(32768)
export const versionKey = { projectId: id, versionId: id }
const entrySchema = z.strictObject({
  name: label,
  group: label,
  route: z.string().trim().min(1).max(2048),
  kind: z.enum(['page', 'drawer', 'dialog']),
  width: z.union([z.literal(0), z.literal(390), z.literal(768)]),
})
export type Entry = z.infer<typeof entrySchema>
const decision = z.strictObject({
  result: z.enum(['todo', 'passed', 'blocked', 'skipped']),
  reason: memo,
})
const itemSchema = entrySchema.extend({
  id,
  hint: memo,
  manual: z.literal(true).optional(),
  ...decision.shape,
})
export type ReviewItem = z.infer<typeof itemSchema>
const eventSchema = z.strictObject({
  itemId: id,
  at: z.int(),
  before: decision,
  after: decision,
  undoneAt: z.int().optional(),
  replaced: z.strictObject({ at: z.int(), entry: entrySchema }).optional(),
})
export const reviewSchema = z
  .strictObject({
    format: z.literal(1),
    id,
    projectId: id,
    sha,
    updatedAt: z.int(),
    revision: z.int().positive(),
    active: z.boolean(),
    currentId: id,
    items: z.array(itemSchema).min(1),
    completed: z.array(label),
    history: z.array(eventSchema),
  })
  .refine((r) => {
    const ids = new Set(r.items.map((i) => i.id))
    const completed = new Set(r.completed)
    const groups = new Set(r.items.map((i) => i.group))
    return (
      ids.size === r.items.length &&
      ids.has(r.currentId) &&
      r.history.every((e) => ids.has(e.itemId)) &&
      completed.size === r.completed.length &&
      r.completed.every((g) => groups.has(g)) &&
      r.items.every((i) => !completed.has(i.group) || i.result === 'passed')
    )
  })
export type ReviewRecord = z.infer<typeof reviewSchema>
export type Review = Omit<ReviewRecord, 'history'> & { undoLabel: string }
export type ReviewSummary = Pick<Review, 'id' | 'projectId' | 'updatedAt' | 'active'> & {
  current: string
  total: number
  passed: number
  blocked: number
  done: boolean
}

const actionSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('select'), itemId: id }),
  z.strictObject({ type: z.literal('add'), entry: entrySchema }),
  z.strictObject({ type: z.literal('correct'), entry: entrySchema }),
  z.strictObject({ type: z.literal('pass'), runId: id }),
  z.strictObject({ type: z.literal('block'), reason: memo.min(1) }),
  z.strictObject({ type: z.literal('skip') }),
  z.strictObject({ type: z.literal('reopen') }),
  z.strictObject({ type: z.literal('undo') }),
  z.strictObject({ type: z.literal('complete'), group: label, checked: z.boolean() }),
  z.strictObject({ type: z.literal('pause') }),
])
export type ReviewAction = z.infer<typeof actionSchema>
const preferenceFields = z.strictObject({
  resumeReview: z.boolean(),
  chatgptHistory: z.boolean(),
  codexThreads: z.boolean(),
})
export const preferencesSchema = preferenceFields.extend({
  format: z.literal(1),
  id: z.literal('preferences'),
  revision: z.int().positive(),
})
export type Preferences = Pick<
  z.infer<typeof preferencesSchema>,
  keyof z.infer<typeof preferenceFields> | 'revision'
>

const modelSlug = z.string().min(1).max(128)
export const modelPreferenceSchema = z.strictObject({
  format: z.literal(1),
  id: z.literal('model'),
  revision: z.int().positive(),
  selected: z.strictObject({ slug: modelSlug, name: z.string().trim().min(1).max(160) }).nullable(),
})
export type ModelPreference = Pick<z.infer<typeof modelPreferenceSchema>, 'revision' | 'selected'>
export type ModelChoice = NonNullable<ModelPreference['selected']>

export const commands = {
  modelCatalog: z.strictObject({}),
  setModel: z.strictObject({ revision: z.int().nonnegative(), slug: modelSlug.nullable() }),
  hasChatGPTDesktop: z.strictObject({}),
  manageUsage: z.strictObject({ action: z.enum(['web', 'copy', 'status', 'desktop']).optional() }),
  preferences: z.strictObject({}),
  setPreference: z.strictObject({
    revision: z.int().nonnegative(),
    field: preferenceFields.keyof(),
    enabled: z.boolean(),
  }),
  progress: z.strictObject({}),
  openReview: z.strictObject(versionKey),
  readReview: z.strictObject(versionKey),
  review: z.strictObject({
    ...versionKey,
    revision: z.int().positive(),
    currentId: id,
    action: actionSchema,
  }),
  example: z.strictObject({}),
  preview: z.strictObject({
    ...versionKey,
    runId: id,
    route: z.string().trim().max(2048),
    service: z
      .strictObject({ origin: z.string().trim().max(96), approved: z.literal(true) })
      .optional(),
  }),
  backdrop: z.strictObject({ runId: id }),
  frame: z.strictObject({
    runId: id,
    bounds: z
      .strictObject({
        x: position,
        y: position,
        width: position,
        height: position,
        device: entrySchema.shape.width,
        covered: z.boolean(),
      })
      .nullable(),
  }),
  stop: z.strictObject({ runId: id }),
  list: z.strictObject({}),
  choose: z.strictObject({ projectId: id.optional() }),
  inspect: z.strictObject({ ticket: id, source: sourceSchema }),
  copyVersionId: z.union([
    z.strictObject({ ...versionKey, sha }),
    z.strictObject({ ticket: id, sha }),
  ]),
  create: z.strictObject({
    ticket: id,
    source: sourceSchema,
    expected: sha,
    directory,
    projectName: label,
    name: label,
    note: memo,
  }),
  rename: z.strictObject({
    projectId: id,
    revision: z.number().int().positive(),
    versionId: id,
    name: label,
    note: memo,
  }),
}
export type Command = keyof typeof commands
export type Input<K extends Command> = z.infer<(typeof commands)[K]>
export interface Output {
  modelCatalog: { preference: ModelPreference; items: ModelChoice[]; issue?: string }
  setModel: ModelPreference
  hasChatGPTDesktop: boolean
  manageUsage: null
  preferences: Preferences
  setPreference: Preferences
  progress: ReviewSummary[]
  openReview: Review
  readReview: Review
  review: Review
  example: Project
  preview: null
  backdrop: string | null
  frame: null
  stop: null
  list: Project[]
  choose: Repository | null
  inspect: Snapshot
  copyVersionId: null
  create: Project
  rename: Project
}
export type Reply<T> = { ok: true; value: T } | { ok: false; message: string }
export type ProjectBridge = <K extends Command>(
  sessionId: string,
  action: K,
  args: Input<K>,
) => Promise<Reply<Output[K]>>

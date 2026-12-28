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
  source: sourceSchema,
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

export const commands = {
  list: z.strictObject({}),
  choose: z.strictObject({ projectId: id.optional() }),
  inspect: z.strictObject({ ticket: id, source: sourceSchema }),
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
  list: Project[]
  choose: Repository | null
  inspect: Snapshot
  create: Project
  rename: Project
}
export type Reply<T> = { ok: true; value: T } | { ok: false; message: string }
export type ProjectBridge = <K extends Command>(
  sessionId: string,
  action: K,
  args: Input<K>,
) => Promise<Reply<Output[K]>>

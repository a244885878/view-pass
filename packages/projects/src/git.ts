import { execFile } from 'node:child_process'
import { realpath } from 'node:fs/promises'
import { basename, relative, posix } from 'node:path'
import type { Application, Commit, Repository, Snapshot, Source } from './contracts'

export class ProjectError extends Error {}

const objectId = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/
const unavailable = '提交或引用在本机不可用。请核对名称、浅克隆范围和本地对象。'
const gitEnv = {
  PATH: process.env.PATH,
  LC_ALL: 'C',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_OPTIONAL_LOCKS: '0',
  GIT_TERMINAL_PROMPT: '0',
  GIT_ALLOW_PROTOCOL: '',
  GIT_NO_LAZY_FETCH: '1',
  GIT_NO_REPLACE_OBJECTS: '1',
}

// 只调用固定的 Git 读取命令，显式关闭可选索引写入、懒加载和仓库的文件监控钩子。
function run(
  root: string,
  args: string[],
  signal: AbortSignal,
  input?: string,
  maxBuffer = 16 * 1024 * 1024,
) {
  signal.throwIfAborted()
  return new Promise<Buffer>((resolve, reject) => {
    const child = execFile(
      process.platform === 'darwin' ? '/usr/bin/git' : 'git',
      [
        '--no-pager',
        '-c',
        'core.fsmonitor=false',
        '-c',
        'core.hooksPath=/dev/null',
        '-c',
        'core.quotePath=false',
        '-c',
        'log.showSignature=false',
        ...args,
      ],
      { cwd: root, env: gitEnv, signal, encoding: 'buffer', timeout: 25_000, maxBuffer },
      (error, stdout) => {
        if (error) {
          reject(
            new ProjectError(
              error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'
                ? '仓库内容超过本次读取上限，请选择较小的应用。'
                : error.killed
                  ? '读取仓库超时，请检查目录后重试。'
                  : unavailable,
            ),
          )
        } else resolve(stdout)
      },
    )
    child.stdin?.on('error', () => {}).end(input)
  })
}

async function git(root: string, args: string[], signal: AbortSignal) {
  return (await run(root, args, signal)).toString('utf8').replace(/\n$/, '')
}

const format = '--format=%H%x00%T%x00%ct%x00%s'
function parseCommit(line: string): Commit {
  const [sha, tree, time, subject = ''] = line.split('\0')
  if (
    !sha ||
    !tree ||
    !objectId.test(sha) ||
    !objectId.test(tree) ||
    !Number.isSafeInteger(Number(time))
  )
    throw new ProjectError(unavailable)
  return { sha, tree, committedAt: Number(time) * 1000, subject: subject.slice(0, 500) }
}
export function oneObject(matches: string[]) {
  if (matches.length > 1) throw new ProjectError('短 SHA 不唯一，请输入更多位提交 ID。')
  if (!matches[0] || !objectId.test(matches[0])) throw new ProjectError(unavailable)
  return matches[0]
}

export async function readRef(root: string, ref: string, signal: AbortSignal) {
  // 完整的分支和标签名也可能被 Git 的模糊名称规则改写，先精确取对象再剥离附注标签。
  await git(root, ['check-ref-format', ref], signal)
  const target = await git(root, ['show-ref', '--verify', '--hash', ref], signal)
  if (!objectId.test(target)) throw new ProjectError(unavailable)
  const sha = await git(
    root,
    ['rev-parse', '--verify', '--end-of-options', target + '^{commit}'],
    signal,
  )
  if (!objectId.test(sha)) throw new ProjectError(unavailable)
  return sha
}

async function resolveCommit(root: string, source: Source, signal: AbortSignal) {
  let sha: string
  if (source.kind === 'commit') {
    // 只接受唯一的提交对象。不能让同名分支、标签或 Git 修订表达式改变结果。
    const ids = await git(
      root,
      ['rev-parse', '--disambiguate=' + source.value.toLowerCase()],
      signal,
    )
    sha = oneObject(ids.split('\n').filter(Boolean))
    if (!sha.startsWith(source.value.toLowerCase())) throw new ProjectError(unavailable)
    if ((await git(root, ['cat-file', '-t', sha], signal)) !== 'commit')
      throw new ProjectError('该对象不是提交，请选择 Commit ID。')
  } else {
    sha = await readRef(root, source.value, signal)
  }
  const result = parseCommit(
    await git(root, ['log', '-1', '--no-show-signature', format, sha, '--'], signal),
  )
  if (result.sha !== sha) throw new ProjectError(unavailable)
  return result
}

async function changes(root: string, signal: AbortSignal): Promise<Repository['changes']> {
  try {
    // status 比较工作区时可能执行自定义 clean 过滤器。有此配置时不触碰工作区。
    const config = await git(root, ['config', '--name-only', '--list', '--null'], signal)
    if (config.split('\0').some((k) => k.startsWith('filter.'))) return null
    const result = await git(
      root,
      [
        'status',
        '--porcelain=v1',
        '-z',
        '--untracked-files=all',
        '--no-renames',
        '--ignore-submodules=all',
      ],
      signal,
    )
    const paths = result.split('\0').filter(Boolean)
    return { count: paths.length, files: paths.slice(0, 30).map((line) => line.slice(3)) }
  } catch {
    signal.throwIfAborted()
    return null
  }
}

export async function repository(
  path: string,
  ticket: string,
  signal: AbortSignal,
): Promise<Repository> {
  const selected = await realpath(path).catch(() => {
    throw new ProjectError('所选目录已移动或无法读取，请重新选择。')
  })
  const root = await git(selected, ['rev-parse', '--show-toplevel'], signal).catch(() => {
    throw new ProjectError(
      '没有找到本机 Git 仓库。请选择已有提交的项目目录，并确认本机已安装 Git。',
    )
  })
  const head = await git(root, ['rev-parse', '--verify', 'HEAD'], signal).catch(() => {
    throw new ProjectError('仓库尚无提交。请先在项目中创建一次提交。')
  })
  if (!objectId.test(head)) throw new ProjectError(unavailable)
  const [branch, refs, history, dirty] = await Promise.all([
    git(root, ['symbolic-ref', '--quiet', 'HEAD'], signal).catch(() => null),
    git(
      root,
      ['for-each-ref', '--format=%(refname)', 'refs/heads', 'refs/remotes', 'refs/tags'],
      signal,
    ),
    git(
      root,
      [
        'log',
        '-n',
        '120',
        '--no-show-signature',
        format,
        head,
        '--branches',
        '--remotes',
        '--tags',
        '--',
      ],
      signal,
    ),
    changes(root, signal),
  ])
  const names = refs.split('\n').filter(Boolean)
  return {
    root,
    ticket,
    name: basename(root),
    selected: relative(root, selected) || '.',
    head,
    branch,
    branches: names.filter((name) => !name.startsWith('refs/tags/') && !name.endsWith('/HEAD')),
    tags: names.filter((name) => name.startsWith('refs/tags/')),
    commits: history.split('\n').filter(Boolean).map(parseCommit),
    changes: dirty,
  }
}

export interface TreeFile {
  path: string
  oid: string
  size: number
  mode: string
}
export async function treeFiles(
  root: string,
  sha: string,
  signal: AbortSignal,
): Promise<TreeFile[]> {
  if (!objectId.test(sha)) throw new ProjectError(unavailable)
  const data = await run(root, ['ls-tree', '-r', '-z', '-l', '--full-tree', sha], signal)
  return data
    .toString('utf8')
    .split('\0')
    .filter(Boolean)
    .map((entry) => {
      const tab = entry.indexOf('\t')
      const [mode, , oid, size] = entry.slice(0, tab).trim().split(/\s+/)
      if (
        tab < 0 ||
        !oid ||
        !objectId.test(oid) ||
        !mode ||
        (mode !== '160000' && !Number.isSafeInteger(Number(size)))
      ) {
        throw new ProjectError('提交包含缺失的文件对象，请补全本地仓库后重试。')
      }
      return { path: entry.slice(tab + 1), oid, size: mode === '160000' ? 0 : Number(size), mode }
    })
}

export async function readBlobs(
  root: string,
  files: TreeFile[],
  signal: AbortSignal,
  limit: number,
) {
  const size = files.reduce((n, f) => n + f.size, 0)
  if (size > limit || files.some((f) => !objectId.test(f.oid) || !f.mode.startsWith('100')))
    throw new ProjectError('文件过大或类型无法安全读取。')
  const result = new Map<string, Buffer>()
  if (!files.length) return result
  const bytes = await run(
    root,
    ['cat-file', '--batch'],
    signal,
    files.map((f) => f.oid + '\n').join(''),
    size + files.length * 100,
  )
  let cursor = 0
  for (const file of files) {
    const start = bytes.indexOf(10, cursor) + 1
    if (
      start === 0 ||
      bytes.toString('ascii', cursor, start - 1) !== file.oid + ' blob ' + file.size ||
      bytes[start + file.size] !== 10
    )
      throw new ProjectError('未能完整读取提交内容。')
    result.set(file.path, bytes.subarray(start, start + file.size))
    cursor = start + file.size + 1
  }
  return result
}

function readPackage(bytes?: Buffer): Record<string, unknown> {
  if (bytes) {
    try {
      const pkg = JSON.parse(bytes.toString('utf8'))
      if (pkg && typeof pkg === 'object') return pkg
    } catch {
      /* 无效清单仍可选择所在目录。 */
    }
  }
  return {}
}
function text(input: unknown) {
  return typeof input === 'string' ? input.trim().slice(0, 100) : ''
}
const lockfiles: Record<string, string> = {
  'pnpm-lock.yaml': 'pnpm',
  'yarn.lock': 'yarn',
  'package-lock.json': 'npm',
  'bun.lockb': 'bun',
  'bun.lock': 'bun',
}

async function applications(root: string, files: TreeFile[], signal: AbortSignal) {
  const paths = new Set(files.filter((f) => f.mode.startsWith('100')).map((f) => f.path))
  const manifests = files
    .filter(
      (f) =>
        posix.basename(f.path) === 'package.json' &&
        f.size < 512 * 1024 &&
        f.mode.startsWith('100'),
    )
    .slice(0, 256)
  const packages = await readBlobs(root, manifests, signal, 16 * 1024 * 1024)
  const base = readPackage(packages.get('package.json'))
  const directories = new Set<string>()
  for (const path of paths) {
    if (/(^|\/)(?:package\.json|index\.html?|vite\.config\.[cm]?[jt]s)$/.test(path))
      directories.add(posix.dirname(path))
  }
  const apps: Application[] = []
  for (const directory of directories) {
    const at = (path: string) => posix.join(directory, path)
    const pkg = readPackage(packages.get(at('package.json')))
    const deps = { ...Object(pkg.dependencies), ...Object(pkg.devDependencies) }
    const scripts = Object(pkg.scripts)
    const script =
      typeof scripts.dev === 'string' ? 'dev' : typeof scripts.start === 'string' ? 'start' : null
    const html = paths.has(at('index.html')) || paths.has(at('index.htm'))
    const framework = deps.next
      ? 'Next.js'
      : deps.vite
        ? deps.react
          ? 'React + Vite'
          : deps.vue
            ? 'Vue + Vite'
            : 'Vite'
        : deps.react
          ? 'React'
          : deps.vue
            ? 'Vue'
            : html
              ? '静态网页'
              : '网页项目'
    if (!script && !html && framework === '网页项目' && directories.size > 1) continue
    const lock =
      Object.keys(lockfiles).find((key) => paths.has(at(key))) ??
      Object.keys(lockfiles).find((key) => paths.has(key))
    const manager =
      text(pkg.packageManager) || text(base.packageManager) || (lock && lockfiles[lock]) || ''
    const node = text(Object(pkg.engines).node) || text(Object(base.engines).node)
    apps.push({
      directory,
      script,
      framework,
      name:
        text(pkg.name) ||
        (directory === '.'
          ? basename(root).slice(0, 100)
          : posix.basename(directory).slice(0, 100)),
      manager,
      node,
    })
  }
  if (!apps.length)
    apps.push({
      directory: '.',
      name: basename(root).slice(0, 100),
      framework: '通用项目',
      manager: '',
      node: '',
      script: null,
    })
  return apps
}

export async function inspectSource(
  root: string,
  source: Source,
  signal: AbortSignal,
): Promise<Snapshot> {
  const commit = await resolveCommit(root, source, signal)
  const files = await treeFiles(root, commit.sha, signal)
  const apps = await applications(root, files, signal)
  const warnings: string[] = []
  const modules = files.filter((f) => f.mode === '160000')
  if (modules.length)
    warnings.push(
      '不展开子模块 ' +
        modules
          .slice(0, 3)
          .map((f) => f.path)
          .join('、'),
    )
  if (files.some((f) => f.mode === '120000')) warnings.push('预览不跟随符号链接')
  if (files.some((f) => posix.basename(f.path) === '.gitattributes')) {
    const attrs = files.filter(
      (f) =>
        posix.basename(f.path) === '.gitattributes' && f.mode.startsWith('100') && f.size < 131072,
    )
    if (
      [...(await readBlobs(root, attrs, signal, 2 * 1024 * 1024)).values()].some((f) =>
        f.includes('filter=lfs'),
      )
    )
      warnings.push('已检测到 Git LFS 配置，预览时跳过未下载的大文件')
  }
  return { ...commit, apps, files: files.length, warnings }
}

export async function verifyWorkingCopy(root: string, expected: string, signal: AbortSignal) {
  const head = await git(root, ['rev-parse', '--verify', 'HEAD'], signal)
  if (head !== expected)
    throw new ProjectError('开发服务所在仓库的提交与本版不符。请使用对应本机版本。')
  const dirty = await changes(root, signal)
  if (!dirty || dirty.count)
    throw new ProjectError('无法确认开发服务工作区与所选提交一致。请检查本机改动，或使用固定副本。')
}

import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join, posix } from 'node:path'
import type { Project, Version } from './contracts'
import { ProjectError, readBlobs, treeFiles } from './git'

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'application/javascript',
  '.mjs': 'application/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.otf': 'font/otf',
  '.ttf': 'font/ttf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
}

export function contentType(path: string) {
  return types[posix.extname(path).toLowerCase()]
}

export function assetPath(path: string) {
  return (
    !/[\p{Cc}\\]/u.test(path) &&
    path.split('/').every((part) => part && !part.startsWith('.') && part !== 'node_modules')
  )
}

export function routePath(input: string) {
  const route = input.trim()
  if (!/^\/(?!\/)/.test(route) || route.length > 2048 || /[\p{Cc}\\]|%(?:00|2f|5c)/iu.test(route))
    throw new ProjectError('请输入以 / 开头的站内路径。')
  try {
    const decoded = decodeURIComponent(route.split(/[?#]/, 1)[0]!)
    if (decoded.split('/').some((p) => p.startsWith('.')) || /[\p{Cc}\\]/u.test(decoded))
      throw new Error()
    const url = new URL(route, 'https://site.invalid')
    return url.pathname + url.search + url.hash
  } catch {
    throw new ProjectError('站内路径包含无效字符。')
  }
}

export interface Resource {
  body: Buffer
  type: string
  verified: boolean
}
export interface Site {
  routes: string[]
  read(route: string, document: boolean): Promise<Resource | undefined>
  verify?(): Promise<void>
}

function pageRoutes(pages: string[]) {
  return pages
    .map((page) =>
      page === 'index.html' ? '/' : '/' + page.split('/').map(encodeURIComponent).join('/'),
    )
    .sort()
}

// 只取入口清单，加载审查记录不必提前展开整份网页副本。
export async function htmlRoutes(project: Project, version: Version, signal: AbortSignal) {
  const prefix = project.directory === '.' ? '' : project.directory + '/'
  const paths = (await treeFiles(project.root, version.sha, signal))
    .filter((file) => file.path.startsWith(prefix) && file.mode.startsWith('100'))
    .map((file) => file.path.slice(prefix.length))
    .filter((path) => assetPath(path) && /\.html?$/i.test(path))
  return pageRoutes(paths)
}

function staticSite(files: Map<string, Buffer>, example = false): Site {
  const pages = [...files.keys()].filter((name) => /\.html?$/i.test(name))
  if (!pages.length)
    throw new ProjectError('此应用没有可直接打开的 HTML。可连接已启动的本机开发服务。')
  const routes = example ? ['/courses', '/courses/1'] : pageRoutes(pages)
  return {
    routes,
    async read(route, document) {
      const pathname = decodeURIComponent(routePath(route).split(/[?#]/, 1)[0]!)
      let key = pathname.slice(1)
      if (example && document && (/^\/courses(?:\/[1-4])?\/?$/.test(pathname) || pathname === '/'))
        key = 'index.html'
      if (pathname.endsWith('/') && !key.endsWith('.html')) key += 'index.html'
      const body = files.get(key)
      const type = contentType(key)
      if (!body || !type || document !== type.startsWith('text/html')) return
      if (
        document &&
        /<script\b[^>]*\bsrc\s*=\s*["'][^"']+\.(?:jsx|tsx|ts|vue)(?:[?#][^"']*)?["']/i.test(
          body.toString('utf8'),
        )
      )
        throw new ProjectError(
          '这个入口需要编译。请连接已启动的本机开发服务，或选择包含构建产物的应用。',
        )
      return { body, type, verified: true }
    },
  }
}

// 固定版只取所选 Git 树中的网页文件。副本驻留内存，原仓库无 checkout、软链接解析或脚本执行。
export async function commitSite(
  project: Project,
  version: Version,
  signal: AbortSignal,
): Promise<Site> {
  const prefix = project.directory === '.' ? '' : project.directory + '/'
  const tree = await treeFiles(project.root, version.sha, signal)
  const files = tree.filter(
    (file) =>
      file.path.startsWith(prefix) &&
      file.mode.startsWith('100') &&
      assetPath(file.path.slice(prefix.length)) &&
      contentType(file.path),
  )
  const contents = await readBlobs(project.root, files, signal, 80 * 1024 * 1024)
  const copy = new Map<string, Buffer>()
  for (const [path, body] of contents) {
    if (
      body.length < 1024 &&
      body.toString('utf8', 0, 80).startsWith('version https://git-lfs.github.com/spec/')
    )
      throw new ProjectError('固定提交包含尚未展开的 Git LFS 文件，无法完整预览。')
    copy.set(path.slice(prefix.length), body)
  }
  return staticSite(copy)
}

export function builtInSite(directory: string) {
  const files = new Map<string, Buffer>()
  const hash = createHash('sha256')
  function read(path: string) {
    for (const entry of readdirSync(join(directory, path), { withFileTypes: true }).sort((a, b) =>
      a.name < b.name ? -1 : 1,
    )) {
      const name = posix.join(path, entry.name)
      if (entry.isDirectory()) read(name)
      if (entry.isFile() && contentType(name)) {
        const bytes = readFileSync(join(directory, name))
        files.set(name, bytes)
        hash.update(name + '\0' + bytes.length + '\0').update(bytes)
      }
    }
  }
  read('')
  return { digest: hash.digest('hex'), site: staticSite(files, true) }
}

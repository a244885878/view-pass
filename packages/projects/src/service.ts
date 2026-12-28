import { execFile } from 'node:child_process'
import { realpath } from 'node:fs/promises'
import { get } from 'node:http'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { Project, Version } from './contracts'
import { ProjectError, verifyWorkingCopy } from './git'
import { contentType, routePath, type Resource, type Site } from './site'

const run = promisify(execFile)
const noService = '无法核对监听进程。请在项目目录启动仅限本机访问的前端服务，再检查端口。'

export function servicePort(origin: string) {
  const match = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\]):([1-9][0-9]{3,4})\/?$/.exec(origin)
  if (!match || Number(match[2]) < 1024 || Number(match[2]) > 65535)
    throw new ProjectError('请输入本机开发服务地址，例如 http://localhost:5173。')
  return { port: Number(match[2]), host: match[1]! }
}

type Listener = { port: number; address: string; pid: string }
async function owner(origin: string, project: Project, signal: AbortSignal): Promise<Listener> {
  const { port, host } = servicePort(origin)
  if (process.platform !== 'darwin') throw new ProjectError('当前仅在 macOS 上支持连接本机服务。')
  const lsof = async (args: string[]) => {
    const result = await run('/usr/sbin/lsof', ['-nP', '-a', ...args], {
      signal,
      timeout: 5000,
      encoding: 'utf8',
    }).catch(() => {
      throw new ProjectError(noService)
    })
    return result.stdout.trim().split('\n')
  }
  const listeners = await lsof(['-iTCP:' + port, '-sTCP:LISTEN', '-Fpn'])
  let pid = ''
  const matches: Listener[] = []
  for (const line of listeners) {
    if (/^p\d+$/.test(line)) pid = line.slice(1)
    if (!pid || !line.startsWith('n')) continue
    for (const ip of ['127.0.0.1', '[::1]']) {
      if ((host === 'localhost' || ip === host) && line === 'n' + ip + ':' + port)
        matches.push({ pid, address: ip === '[::1]' ? '::1' : ip, port })
    }
  }
  const listener = matches[0]
  if (!listener || matches.some((x) => x.pid !== listener.pid)) throw new ProjectError(noService)
  const cwd = (await lsof(['-p', listener.pid, '-d', 'cwd', '-Fn']))
    .find((line) => line.startsWith('n'))
    ?.slice(1)
  const directory = cwd && (await realpath(cwd))
  if (
    !directory ||
    (directory !== join(project.root, project.directory) && directory !== project.root)
  )
    throw new ProjectError('端口由其他目录的进程占用，请核对项目和服务地址。')
  return listener
}

export class VersionMismatchError extends ProjectError {
  constructor() {
    super('服务返回的版本与当前固定提交不符，已停止预览。')
  }
}

// Vite 预构建目录只放行直接引用的依赖文件，普通页面仍不接受任何点目录。
function localUrl(route: string, document: boolean) {
  const dependency =
    !document &&
    /^\/node_modules\/\.vite\/deps\/[\w@+-][\w@+.-]*\.(?:m?js|css)(?:\?v=[\da-z]+)?$/i.test(route)
  const url = new URL(dependency ? route : routePath(route), 'http://localhost')
  const path = decodeURIComponent(url.pathname)
  if (/(^|\/)(?:api|graphql|@fs)(?:\/|$)/i.test(path) || path.includes('%'))
    throw new ProjectError('此路径不属于允许读取的前端页面或资源。')
  return url
}

export function serviceAsset(route: string) {
  let url: URL
  try {
    url = localUrl(route, false)
  } catch {
    return false
  }
  const path = decodeURIComponent(url.pathname)
  if (
    [...url.searchParams.keys()].some((key) => !['v', 't', 'import', 'direct', 'url'].includes(key))
  )
    return false
  return (
    (!!contentType(path) && !/\.html?$/i.test(path)) ||
    /\.(jsx|tsx?|vue)$/.test(path) ||
    ['/@vite/client', '/@vite/env', '/@react-refresh'].includes(path)
  )
}

// 只转发明确核准的站内路径和前端资源。固定回环 IP，绝不转发 Cookie、授权头或 3xx。
function readLocal(
  listener: Listener,
  route: string,
  document: boolean,
  sha: string,
  signal: AbortSignal,
): Promise<Resource> {
  const interrupted = new ProjectError('本机服务没有返回可用页面，请核对地址和启动状态。')
  const url = localUrl(route, document)
  return new Promise((resolve, reject) => {
    const req = get(
      {
        host: listener.address,
        port: listener.port,
        path: url.pathname + url.search,
        agent: false,
        signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
        headers: { Accept: document ? 'text/html' : '*/*', 'Accept-Encoding': 'identity' },
      },
      (res) => {
        const failed = (error: ProjectError) => {
          res.destroy()
          reject(error)
        }
        if (res.statusCode !== 200) return failed(interrupted)
        const revision = res.headers['x-viewpass-commit']
        if (revision !== undefined && revision !== sha) return failed(new VersionMismatchError())
        const type = res.headers['content-type']?.split(';')[0]?.trim() ?? ''
        if (
          document
            ? type !== 'text/html'
            : !(
                /^(image|audio|video|font)\//.test(type) ||
                [
                  'text/css',
                  'application/javascript',
                  'text/javascript',
                  'application/font-woff',
                ].includes(type)
              )
        )
          return failed(new ProjectError('服务响应类型与请求的网页或资源不符。'))
        const chunks: Buffer[] = []
        let total = 0
        res.on('error', () => reject(interrupted))
        res.on('data', (chunk: Buffer) => {
          total += chunk.length
          if (total > 12 * 1024 * 1024)
            return failed(new ProjectError('本机资源超出单文件大小限制。'))
          chunks.push(chunk)
        })
        res.on('end', () =>
          resolve({
            type: res.headers['content-type'] || type,
            verified: revision === sha,
            body: Buffer.concat(chunks),
          }),
        )
      },
    )
    req.on('error', () => reject(interrupted))
  })
}

export async function serviceSite(
  project: Project,
  version: Version,
  origin: string,
  signal: AbortSignal,
): Promise<Site> {
  if (project.root === 'viewpass:academy') throw new ProjectError('示例不使用外部服务。')
  const listener = await owner(origin, project, signal)
  await verifyWorkingCopy(project.root, version.sha, signal)
  return {
    routes: ['/'],
    async read(route, document) {
      // pnpm 安装的 Vite 有时发出绝对文件引用，仅改用同一服务的公开虚拟模块。
      // 任何原始 /@fs/ 路径均不向开发服务转发。
      if (!document && /^\/(@fs|node_modules)\/.+\/vite\/dist\/client\/env\.mjs$/.test(route))
        route = '/@vite/env'
      if (!document && !serviceAsset(route)) return
      return readLocal(listener, route, document, version.sha, signal)
    },
    async verify() {
      const current = await owner(origin, project, signal)
      if (current.pid !== listener.pid || current.address !== listener.address)
        throw new ProjectError('开发服务已变化，请重新连接。')
      await verifyWorkingCopy(project.root, version.sha, signal)
    },
  }
}

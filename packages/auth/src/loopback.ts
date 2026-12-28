import { createServer, type ServerResponse } from 'node:http'
import { AuthError } from './errors'

const path = '/auth/callback'

function reply(res: ServerResponse, status: number, message: string) {
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    'X-Content-Type-Options': 'nosniff',
    Connection: 'close',
  })
  // 不回显授权码、URL 或来自授权服务器的错误描述。
  res.end(
    `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>ViewPass</title><h1>ViewPass</h1><p>${message}</p></html>`,
  )
}

/** 每轮登录各自绑定一个临时端口。无关请求不消耗本轮回调。 */
export function receiveCallback(
  state: string,
  signal: AbortSignal,
  open: (redirectUri: string) => Promise<void>,
): Promise<{ params: URLSearchParams; redirectUri: string }> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    let settled = false
    let redirectUri: string
    let host: string
    const server = createServer({ headersTimeout: 5000, requestTimeout: 10000 }, (req, res) => {
      const raw = req.url ?? ''
      if (
        settled ||
        req.method !== 'GET' ||
        req.headers.host !== host ||
        !raw.startsWith(path + '?')
      ) {
        reply(res, 404, '未找到此页面。')
        return
      }
      const params = new URLSearchParams(raw.slice(path.length + 1))
      if (params.getAll('state').length !== 1 || params.get('state') !== state) {
        reply(res, 400, '登录请求无效或已过期。请返回 ViewPass 重新登录。')
        return
      }
      reply(res, 200, '已收到授权响应，请返回 ViewPass 查看登录结果。可以关闭此页面。')
      finish()
      resolve({ params, redirectUri })
    })

    function finish() {
      settled = true
      signal.removeEventListener('abort', abort)
      server.close()
      server.closeIdleConnections()
    }
    function fail(error: unknown) {
      if (settled) return
      finish()
      server.closeAllConnections()
      reject(error)
    }
    function abort() {
      fail(signal.reason)
    }
    signal.addEventListener('abort', abort, { once: true })
    server.on('error', () => fail(new AuthError('listener')))
    server.listen({ host: '127.0.0.1', port: 0, signal }, () => {
      const address = server.address()
      if (!address || typeof address === 'string') return fail(new AuthError('listener'))
      host = '127.0.0.1:' + address.port
      redirectUri = 'http://' + host + path
      void open(redirectUri).catch(() => fail(new AuthError('browser')))
    })
  })
}

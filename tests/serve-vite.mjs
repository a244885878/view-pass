// 仅由桌面测试启动，服务目录是本次测试新建的临时项目。
import { createRequire } from 'node:module'
import { pathToFileURL, URL } from 'node:url'
import process from 'node:process'

const require = createRequire(new URL('../apps/desktop/package.json', import.meta.url))
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href)
const server = await createServer({
  configFile: false,
  logLevel: 'silent',
  resolve: { preserveSymlinks: true },
  server: { host: '127.0.0.1', port: 0, open: false },
  optimizeDeps: { include: ['react', 'react-dom/client'] },
})
process.stdin.on('end', async () => {
  await server.close()
  process.exit()
})
process.stdin.resume()
await server.listen()
process.stdout.write(String(server.httpServer.address().port) + '\n')

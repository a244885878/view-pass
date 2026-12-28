import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

// macOS 从应用包读取菜单栏名称。保留原来的开发可执行文件和依赖，仅为本项目准备本地启动包。
export function desktopExecutable(root = import.meta.dirname) {
  const require = createRequire(import.meta.url)
  const executable: string = require('electron')
  if (process.platform !== 'darwin') return executable
  const source = dirname(dirname(executable))
  const cache = join(root, 'out', 'runtime')
  const version: string = require('electron/package.json').version
  const release = join(cache, version + '-' + process.arch)
  const appName = 'ViewPass.app'
  const binary = join(release, appName, 'Contents', 'MacOS', 'Electron')
  if (existsSync(binary)) return binary

  // 依赖升级后重建，复制或改名中断时也不会复用半成品。
  mkdirSync(cache, { recursive: true })
  const temp = mkdtempSync(join(cache, '.prepare-'))
  try {
    const bundle = join(temp, appName)
    execFileSync('/bin/cp', ['-cR', dirname(source), bundle])
    for (const [key, value] of Object.entries({
      CFBundleName: 'ViewPass',
      CFBundleDisplayName: 'ViewPass',
      CFBundleIdentifier: 'io.github.viewpass.desktop.dev',
    }))
      execFileSync('/usr/bin/plutil', [
        '-replace',
        key,
        '-string',
        value,
        join(bundle, 'Contents', 'Info.plist'),
      ])
    if (!existsSync(binary)) renameSync(temp, release)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
  return binary
}

if (import.meta.main) {
  const { createServer, preview } = await import('electron-vite')
  process.env.ELECTRON_EXEC_PATH = desktopExecutable()
  process.env.ELECTRON_CLI_ARGS = JSON.stringify(process.argv.slice(3))
  if (process.argv[2] === 'dev') await createServer({}, {})
  else await preview({}, { skipBuild: true })
}

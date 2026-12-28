import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import { createRequire } from 'node:module'
import { join, relative, sep } from 'node:path'
import { promisify } from 'node:util'

// Electron 会把 default_app.asar 当作目录。清理时只读写磁盘上的真实文件。
const { readdir, realpath, rm, rmdir }: typeof fs = process.versions.electron
  ? createRequire(import.meta.url)('original-fs').promises
  : fs
const execute = promisify(execFile)
const release = /^\d+\.\d+\.\d+(?:-[\w.-]+)?-(?:arm64|x64)$/
const mac = {
  async processes() {
    // 只读可执行文件路径，不收集命令行参数。
    const { stdout } = await execute('/bin/ps', ['-axww', '-o', 'comm='])
    return stdout.split('\n')
  },
  async bundleId(bundle: string) {
    const plist = join(bundle, 'Contents', 'Info.plist')
    if ((await realpath(plist)) !== plist) return
    const { stdout } = await execute('/usr/bin/plutil', [
      '-extract',
      'CFBundleIdentifier',
      'raw',
      plist,
    ])
    return stdout.trim()
  },
}

// 只允许从本项目的本地运行时发起清理。程序包、外部 Electron 和链接的缓存均不参与。
export async function pruneRuntimes(appPath: string, executable = process.execPath, inspect = mac) {
  const cache = join(await realpath(appPath), 'out', 'runtime')
  const [current] = relative(cache, executable).split(sep)
  if (!current || !release.test(current)) return
  const active = join(cache, current, 'ViewPass.app')
  if (
    executable !== join(active, 'Contents', 'MacOS', 'Electron') ||
    (await realpath(executable)) !== executable
  )
    return

  const others = (await readdir(cache, { withFileTypes: true })).filter(
    (entry) => entry.isDirectory() && entry.name !== current && release.test(entry.name),
  )
  if (!others.length) return
  const processes = await inspect.processes()
  if (!processes.includes(executable)) return
  const id = await inspect.bundleId(active)
  if (!id) return

  for (const entry of others) {
    const directory = join(cache, entry.name)
    const bundle = join(directory, 'ViewPass.app')
    if (processes.some((path) => path.startsWith(bundle + sep))) continue
    try {
      if ((await realpath(bundle)) !== bundle || (await inspect.bundleId(bundle)) !== id) continue
      // 只移除本应用的副本，版本目录内如有其他文件则保留。
      await rm(bundle, { recursive: true, force: true })
      if (!(await readdir(directory)).length) await rmdir(directory)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
        console.warn('未能清理旧版 ViewPass 运行时，将在下次启动时重试。', entry.name)
    }
  }
}

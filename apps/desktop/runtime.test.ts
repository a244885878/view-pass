import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { pruneRuntimes } from './src/main/runtime-cache'

const roots: string[] = []
afterEach(() => {
  vi.restoreAllMocks()
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function fixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'viewpass-runtime-')))
  roots.push(root)
  const cache = join(root, 'out', 'runtime')
  function install(name: string, destination = cache) {
    const folder = join(destination, name)
    const bundle = join(folder, 'ViewPass.app')
    const binary = join(bundle, 'Contents', 'MacOS', 'Electron')
    mkdirSync(dirname(binary), { recursive: true })
    writeFileSync(binary, 'runtime')
    return { folder, bundle, binary }
  }
  const current = install('45.8.2-arm64')
  const running = [current.binary]
  const inspect = {
    processes: vi.fn(async () => running),
    bundleId: vi
      .fn<(bundle: string) => Promise<string>>()
      .mockResolvedValue('io.github.viewpass.desktop.dev'),
  }
  const prune = () => pruneRuntimes(root, current.binary, inspect)
  return { root, cache, install, current, inspect, running, prune }
}

it('升级或回退后只保留当前版本和架构，再次启动没有旧版本时不读进程列表', async () => {
  const { current, inspect, install, prune } = fixture()
  const old = ['44.0.0-arm64', '45.8.2-x64', '46.0.0-beta.1-arm64'].map((name) => install(name))
  await prune()
  for (const entry of old) expect(existsSync(entry.folder)).toBe(false)
  expect(existsSync(current.binary)).toBe(true)
  await prune()
  expect(inspect.processes).toHaveBeenCalledTimes(1)
})

it('保留主进程或辅助进程仍占用的版本，退出后下一次启动自动补清', async () => {
  const { install, prune, running } = fixture()
  const main = install('44.0.0-arm64')
  const helper = install('43.0.0-arm64')
  running.push(main.binary, join(helper.bundle, 'Contents', 'Frameworks', 'Electron Helper'))
  await prune()
  expect(existsSync(main.binary)).toBe(true)
  expect(existsSync(helper.binary)).toBe(true)
  running.splice(1)
  await prune()
  expect(existsSync(main.folder)).toBe(false)
  expect(existsSync(helper.folder)).toBe(false)
})

it('跳过其他应用、准备目录和任意目录，保留旧版目录中的用户文件', async () => {
  const { inspect, install, prune } = fixture()
  const other = install('44.0.0-x64')
  const temporary = install('.prepare-abc123')
  const unrelated = install('backup')
  const previous = install('44.0.0-arm64')
  const note = join(previous.folder, 'note.txt')
  writeFileSync(note, '保留')
  inspect.bundleId.mockImplementation(async (bundle) =>
    bundle === other.bundle ? 'other' : 'viewpass',
  )
  await prune()
  expect(existsSync(previous.bundle)).toBe(false)
  for (const item of [other.binary, temporary.binary, unrelated.binary, note])
    expect(existsSync(item)).toBe(true)
})

it.skipIf(process.platform === 'win32')('不跟随缓存、版本目录或应用包的符号链接', async () => {
  const { root, cache, current, inspect, install, prune } = fixture()
  const foreign = install('outside', root)
  const linked = join(cache, '44.0.0-arm64')
  const nested = join(cache, '43.0.0-arm64')
  symlinkSync(foreign.folder, linked)
  mkdirSync(nested)
  symlinkSync(foreign.bundle, join(nested, 'ViewPass.app'))
  await prune()
  expect(existsSync(linked)).toBe(true)
  expect(existsSync(join(nested, 'ViewPass.app'))).toBe(true)
  const proxy = join(root, 'linked')
  mkdirSync(proxy)
  symlinkSync(join(root, 'out'), join(proxy, 'out'))
  const previous = install('42.0.0-arm64')
  const indirect = current.binary.replace(root, proxy)
  inspect.processes.mockResolvedValue([indirect])
  await pruneRuntimes(proxy, indirect, inspect)
  expect(existsSync(previous.binary)).toBe(true)
  expect(existsSync(foreign.binary)).toBe(true)
})

it('进程路径无法核实时不删除，个别应用标识读取失败不影响其他旧版本', async () => {
  const { inspect, install, prune } = fixture()
  const old = install('43.0.0-arm64')
  const unreadable = install('44.0.0-arm64')
  inspect.processes.mockResolvedValueOnce([])
  await prune()
  expect(existsSync(old.binary)).toBe(true)
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
  inspect.bundleId.mockImplementation(async (bundle) => {
    if (bundle === unreadable.bundle) throw new Error('无法读取应用标识')
    return 'viewpass'
  })
  await prune()
  expect(warning).toHaveBeenCalledOnce()
  expect(existsSync(unreadable.binary)).toBe(true)
  expect(existsSync(old.folder)).toBe(false)
})

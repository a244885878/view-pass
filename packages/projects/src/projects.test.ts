import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Records } from './storage'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Projects, oneObject, commitSite } from './index'
import type { Input } from './contracts'

let temp: string
let root: string
let store: string
let original: string
const atMain = { kind: 'branch', value: 'refs/heads/main' } as const
const git = (...args: string[]) =>
  execFileSync(
    'git',
    [
      '-c',
      'core.hooksPath=/dev/null',
      '-c',
      'commit.gpgSign=false',
      '-c',
      'user.name=ViewPass',
      '-c',
      'user.email=test@example.invalid',
      ...args,
    ],
    {
      cwd: root,
      encoding: 'utf8',
      env: { PATH: process.env.PATH, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
    },
  ).trim()
function setup(account = 'alpha') {
  const controller = new AbortController()
  const session = new Projects(join(store, account), controller.signal, () =>
    controller.signal.throwIfAborted(),
  )
  return { session, controller }
}
async function prepare(session: Projects) {
  const repo = await session.choose({}, async () => root)
  const input: Input<'create'> = {
    ticket: repo!.ticket,
    source: atMain,
    directory: 'apps/site',
    expected: original,
    name: '设计验收',
    projectName: '森屿学社',
    note: '首轮',
  }
  return { repo: repo!, input }
}
beforeEach(() => {
  temp = mkdtempSync(join(tmpdir(), 'viewpass-git-'))
  root = join(temp, '含空格的 repo')
  store = join(temp, 'accounts')
  mkdirSync(join(root, 'apps/site'), { recursive: true })
  mkdirSync(join(root, 'docs'))
  git('init', '-b', 'main')
  writeFileSync(join(root, 'apps/site/index.html'), '课程目录')
  writeFileSync(
    join(root, 'apps/site/package.json'),
    JSON.stringify({
      name: '@demo/site',
      devDependencies: { vite: '8' },
      dependencies: { react: '19' },
      scripts: { dev: 'vite' },
    }),
  )
  writeFileSync(join(root, 'pnpm-lock.yaml'), '')
  writeFileSync(join(root, 'docs/index.html'), '静态站')
  git('add', '.')
  git('commit', '-m', '初始提交')
  original = git('rev-parse', 'HEAD')
  git('tag', '-a', 'stable', '-m', '课程')
  git('tag', 'light')
})
afterEach(() => rmSync(temp, { recursive: true, force: true }))

it('T01 按提交读取应用，未提交的路由和应用单独列出，仓库与暂存区只读', async () => {
  mkdirSync(join(root, 'temp'))
  writeFileSync(join(root, 'temp/index.html'), '不属于此版本')
  writeFileSync(join(root, 'apps/site/index.html'), '修改中')
  git('add', 'apps/site/index.html')
  const index = readFileSync(join(root, '.git/index'))
  const { session } = setup()
  const { repo, input } = await prepare(session)
  expect(repo.changes?.files).toEqual(['apps/site/index.html', 'temp/index.html'])
  expect(repo.commits[0]).toMatchObject({ sha: original, subject: '初始提交' })
  const snapshot = await session.inspect(input)
  expect(snapshot.apps).toMatchObject([
    { directory: 'apps/site', framework: 'React + Vite', manager: 'pnpm', script: 'dev' },
    { directory: 'docs', framework: '静态网页' },
  ])
  expect(snapshot.files).toBe(4)
  expect(readFileSync(join(root, '.git/index'))).toEqual(index)
  expect(readFileSync(join(root, 'apps/site/index.html'), 'utf8')).toBe('修改中')
})

it('T18 / T19 分支、附注标签、轻量标签和短提交均固定，重复建版独立，提交前再次核对引用', async () => {
  const { session } = setup()
  const { input } = await prepare(session)
  const a = await session.create(input)
  const { input: second } = await prepare(session)
  const b = await session.create({
    ...second,
    name: '回归复核',
    source: { kind: 'tag', value: 'refs/tags/stable' },
  })
  expect(b.id).toBe(a.id)
  expect(b.versions).toHaveLength(2)
  expect(b.versions[0]!.id).not.toBe(b.versions[1]!.id)
  const { input: third } = await prepare(session)
  for (const source of [
    { kind: 'tag', value: 'refs/tags/light' },
    { kind: 'commit', value: original.slice(0, 10) },
  ] as const) {
    expect((await session.inspect({ ...third, source })).sha).toBe(original)
  }
  git('commit', '--allow-empty', '-m', '移动分支')
  git('tag', '-f', 'stable')
  await expect(session.create(third)).rejects.toThrow(/指向已变化/)
  const recovered = setup().session.list()
  expect(recovered).toEqual([b])
  expect(recovered[0]!.versions.map((v) => v.sha)).toEqual([original, original])
  expect(setup('beta').session.list()).toEqual([])
})

it('T21 缺失或歧义引用、非提交对象均停止，不回退到 HEAD', async () => {
  const { session } = setup()
  const { input } = await prepare(session)
  expect(() => oneObject(['a', 'b'])).toThrow(/不唯一/)
  const tree = git('rev-parse', 'HEAD^{tree}')
  git('tag', 'no-commit', tree)
  git('tag', 'refs/heads/missing')
  git('branch', 'refs/tags/missing')
  for (const source of [
    { kind: 'tag', value: 'refs/tags/no-commit' },
    { kind: 'commit', value: tree },
    { kind: 'branch', value: 'refs/heads/missing' },
    { kind: 'tag', value: 'refs/tags/missing' },
    { kind: 'commit', value: original + '0'.repeat(24) },
    { kind: 'commit', value: '0'.repeat(40) },
  ] as const) {
    await expect(session.inspect({ ...input, source })).rejects.toThrow()
  }
  expect(session.list()).toEqual([])
})

it('T50 账号锁定和旧选择均不可再写入，重复保存不新增版本', async () => {
  const { session, controller } = setup()
  const stale = await prepare(session)
  const { input } = await prepare(session)
  await expect(session.create(stale.input)).rejects.toThrow()
  const [saved, duplicate] = await Promise.allSettled([
    session.create(input),
    session.create(input),
  ])
  expect([saved, duplicate].filter((x) => x.status === 'fulfilled')).toHaveLength(1)
  expect(session.list()[0]?.versions).toHaveLength(1)
  const { input: next } = await prepare(session)
  const pending = session.create(next)
  controller.abort()
  await expect(pending).rejects.toThrow()
  expect(() => session.list()).toThrow()
  expect(setup().session.list()[0]?.versions).toHaveLength(1)
})

it('冲突或损坏时不覆盖记录，旧版可继续查阅', async () => {
  const { session } = setup()
  const { input } = await prepare(session)
  const project = await session.create(input)
  const edit = {
    projectId: project.id,
    versionId: project.versions[0]!.id,
    name: '第二版',
    note: '重命名',
    revision: 1,
  }
  const changed = session.rename(edit)
  expect(() => session.rename(edit)).toThrow(/更新/)
  expect(setup().session.list()).toEqual([changed])
  const dir = join(store, 'alpha', 'projects')
  expect(readdirSync(dir)).toEqual([project.id + '.json'])
  writeFileSync(join(dir, project.id + '.json'), '{')
  expect(() => session.list()).toThrow(/记录/)
})

it('T18 解析提交后分支发生移动，写入前必须重新核对', async () => {
  const { session } = setup()
  const { input } = await prepare(session)
  const inspect = session.inspect.bind(session)
  vi.spyOn(session, 'inspect').mockImplementationOnce(async (request) => {
    const snapshot = await inspect(request)
    git('commit', '--allow-empty', '-m', '扫描期间移动')
    return snapshot
  })
  await expect(session.create(input)).rejects.toThrow(/指向已变化/)
  expect(session.list()).toHaveLength(0)
})

it('T31 记录原子替换后回执中断，按本轮编号重试只保留一条版本', async () => {
  const { session } = setup()
  const { input } = await prepare(session)
  const write = Records.prototype.write
  const spy = vi.spyOn(Records.prototype, 'write').mockImplementationOnce(function (
    this: Records<{ id: string; revision: number }>,
    record,
  ) {
    write.call(this, record)
    throw new Error('保存未能确认')
  })
  try {
    await expect(session.create(input)).rejects.toThrow('保存未能确认')
    await expect(session.create({ ...input, name: '另一个名称' })).rejects.toThrow(/已有保存记录/)
    const result = await session.create(input)
    expect(result.versions).toHaveLength(1)
    expect(setup().session.list()).toEqual([result])
    expect(spy).toHaveBeenCalledTimes(1)
  } finally {
    spy.mockRestore()
  }
})
it('T14 仅预览固定应用已提交的网页文件，入口、符号链接与编译依赖分开处理', async () => {
  const { session, controller } = setup()
  const add = (file: string, data: string) => writeFileSync(join(root, 'apps/site', file), data)
  add('中文.html', '页面二')
  add('main.css', 'body{color:green}')
  add('app.html', '<script type="module" src="/src/main.tsx"></script>')
  symlinkSync('index.html', join(root, 'apps/site/alias.html'))
  git('add', '.')
  git('commit', '-m', '新增页面')
  const { input } = await prepare(session)
  const project = await session.create({ ...input, expected: git('rev-parse', 'HEAD') })
  add('index.html', '工作区内容')
  const site = await commitSite(project, project.versions[0]!, controller.signal)
  expect(site.routes).toEqual(['/', '/%E4%B8%AD%E6%96%87.html', '/app.html'])
  expect((await site.read('/', true))?.body.toString()).toBe('课程目录')
  expect((await site.read('/中文.html?token=no', true))?.body.toString()).toBe('页面二')
  expect((await site.read('/main.css', false))?.body.toString()).toBe('body{color:green}')
  for (const route of ['/alias.html', '/docs/index.html', '/package.json', '/main.css'])
    expect(await site.read(route, true)).toBeUndefined()
  await expect(site.read('/app.html', true)).rejects.toThrow(/需要编译/)
  add('large.jpg', 'version https://git-lfs.github.com/spec/v1\noid sha256:placeholder')
  git('add', 'apps/site/large.jpg')
  git('commit', '-m', '增加未展开资源')
  const { input: more } = await prepare(session)
  const updated = await session.create({ ...more, expected: git('rev-parse', 'HEAD') })
  await expect(commitSite(updated, updated.versions[0]!, controller.signal)).rejects.toThrow(
    /Git LFS/,
  )
  expect((await site.read('/', true))?.body.toString()).toBe('课程目录')
})

it('仅复制当前账号已核实的提交或版本，切换仓库与退出后收回权限', async () => {
  const { session, controller } = setup()
  const { input } = await prepare(session)
  const pending = { ticket: input.ticket, sha: original }
  expect(() => session.versionIdentifier(pending)).toThrow()
  await session.inspect(input)
  expect(session.versionIdentifier(pending)).toBe(original)
  expect(() => session.versionIdentifier({ ...pending, sha: '0'.repeat(40) })).toThrow()
  const other = await prepare(session)
  expect(() => session.versionIdentifier(pending)).toThrow()
  const project = await session.create(other.input)
  const saved = { projectId: project.id, versionId: project.versions[0]!.id, sha: original }
  expect(session.versionIdentifier(saved)).toBe(original)
  expect(() => setup('beta').session.versionIdentifier(saved)).toThrow()
  controller.abort()
  expect(() => session.versionIdentifier(saved)).toThrow()
})

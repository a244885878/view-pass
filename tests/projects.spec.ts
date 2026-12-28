import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import {
  authorize,
  expectBackground,
  launchBackground,
  logout,
  pickFolder,
  screenshot,
} from './support'

test('T01、T18–21、T51 选择应用、新建独立版本、重启回查与切换账号', async () => {
  test.setTimeout(60000)
  const root = test.info().outputPath('课程仓库')
  const profile = test.info().outputPath('profile')
  mkdirSync(join(root, 'apps/academy'), { recursive: true })
  mkdirSync(join(root, 'website'), { recursive: true })
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=ViewPass',
        '-c',
        'user.email=test@example.invalid',
        '-c',
        'core.hooksPath=/dev/null',
        ...args,
      ],
      {
        cwd: root,
        encoding: 'utf8',
        env: { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', PATH: process.env.PATH },
      },
    ).trim()
  git('init', '-b', 'main')
  writeFileSync(join(root, 'apps/academy/index.html'), '<h1>课程目录</h1>')
  writeFileSync(join(root, 'website/index.html'), '<h1>第二个应用</h1>')
  git('add', '.')
  git('commit', '-m', '调整课程详情页的时间选择')
  git('tag', '-a', 'v1.0', '-m', '课程')
  const first = git('rev-parse', 'HEAD')
  const local = join(root, 'local-only.html')
  writeFileSync(local, '未提交的内容')
  let app = await launchBackground(profile)
  try {
    let win = await app.firstWindow()
    await authorize(app, win, 'A', false, false)
    await expect(win.getByText('还没有本地项目')).toBeVisible()
    await screenshot(win, 'welcome')
    await pickFolder(app, root)
    await win.getByRole('button', { name: '添加本地项目' }).click()
    const modal = win.getByRole('dialog')
    const save = modal.getByRole('button', { name: '创建版本' })
    await expect(modal.getByText(first, { exact: true })).toBeVisible()
    await expect(save).toBeDisabled()
    await modal.getByText(/工作区有 1 处改动/).click()
    await expect(modal.getByText('local-only.html')).toBeVisible()
    await modal.getByRole('combobox', { name: '应用目录' }).click()
    await win.getByText('apps/academy', { exact: true }).last().click()
    await modal.getByRole('textbox', { name: '项目名称' }).fill('森屿学社')
    await modal.getByRole('textbox', { name: '版本名称' }).fill('设计验收')
    await screenshot(win, 'create')
    git('commit', '--allow-empty', '-m', '更新预约说明')
    await save.click()
    await expect(modal.getByText(/来源指向已变化/)).toBeVisible()
    await modal.getByRole('button', { name: '重新核对' }).click()
    await expect(modal.getByText(git('rev-parse', 'HEAD'), { exact: true })).toBeVisible()
    await modal.getByText('标签', { exact: true }).click()
    await expect(modal.getByText(first, { exact: true })).toBeVisible()
    await save.click()
    await expect(win.getByRole('heading', { name: '设计验收' })).toBeVisible()
    await win.getByRole('button', { name: '新建版本' }).click()
    await modal.getByText('提交 ID', { exact: true }).click()
    const entry = modal.getByRole('combobox', { name: '提交 ID' })
    await entry.fill('0000000000000000')
    await expect(modal.getByText(/提交或引用在本机不可用/)).toBeVisible()
    await expect(save).toBeDisabled()
    await entry.fill(first.slice(0, 10))
    await entry.press('Tab')
    await expect(modal.getByText(/同一提交已有 1 个版本/)).toBeVisible()
    await modal.getByRole('textbox', { name: '版本名称' }).fill('产品走查')
    await save.click()
    await expect(win.getByRole('heading', { name: '产品走查' })).toBeVisible()
    await expect(win.getByText(first.slice(0, 10), { exact: true })).toHaveCount(2)
    await screenshot(win, 'library')
    await app.close()
    app = await launchBackground(profile)
    win = await app.firstWindow()
    await expect(win.getByRole('heading', { name: '森屿学社' })).toBeVisible()
    await expect(win.getByRole('heading', { name: '设计验收' })).toBeVisible()
    await expect(win.getByRole('heading', { name: '产品走查' })).toBeVisible()
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(525, 650))
    await expect.poll(() => win.evaluate(() => innerWidth)).toBe(525)
    await screenshot(win, 'small-library')
    expect(await win.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(1320, 860))
    const id = await win.evaluate(
      async () => (await Reflect.get(window, 'viewPass').getState()).sessionId as string,
    )
    await logout(win)
    await authorize(app, win, 'B', false, true, true)
    await expect(win.getByText('还没有本地项目')).toBeVisible()
    await expect(win.getByText('设计验收')).toHaveCount(0)
    expect(
      await win.evaluate(async (id) => {
        const api = Reflect.get(window, 'viewPass')
        return [
          (await api.workspace(id, 'list', {})).ok,
          (await api.workspace((await api.getState()).sessionId, 'choose', { root: '/' })).ok,
        ]
      }, id),
    ).toEqual([false, false])
    await expectBackground(app)
    expect(readFileSync(local, 'utf8')).toBe('未提交的内容')
    expect(git('status', '--porcelain')).toBe('?? local-only.html')
  } finally {
    await app.close()
  }
})

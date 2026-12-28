import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { AccountPreferences } from './preferences'
import { commands } from './contracts'

const dirs: string[] = []
function account() {
  const directory = mkdtempSync(join(tmpdir(), 'viewpass-settings-'))
  dirs.push(directory)
  return () => new AccountPreferences(directory, () => {})
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

it('默认模型按账号隔离，保存、重开和取消选择不改变旧版对话设置', () => {
  const first = account()
  const second = account()
  const prefs = first().set({ revision: 0, field: 'resumeReview', enabled: false })
  const selected = { slug: 'example-1', name: '示例一' }
  expect(first().readModel()).toEqual({ revision: 0, selected: null })
  expect(first().setModel(0, selected)).toEqual({ revision: 1, selected })
  expect(first().readModel()).toEqual({ revision: 1, selected })
  expect(second().readModel()).toEqual({ revision: 0, selected: null })
  expect(() => first().setModel(0, null)).toThrow('记录已更新')
  expect(first().readModel().selected).toEqual(selected)
  expect(first().setModel(1, null)).toEqual({ revision: 2, selected: null })
  expect(first().read()).toEqual(prefs)
})

it('设置接口不接受界面传入的名称、令牌或外部地址', () => {
  expect(
    commands.setModel.safeParse({ revision: 0, slug: 'model-a', name: '伪造名称' }).success,
  ).toBe(false)
  expect(commands.modelCatalog.safeParse({ token: 'private' }).success).toBe(false)
  expect(commands.manageUsage.safeParse({ url: 'https://example.invalid' }).success).toBe(false)
  for (const action of ['web', 'desktop', 'copy', 'status']) {
    expect(commands.manageUsage.safeParse({ action }).success).toBe(true)
    expect(commands.manageUsage.safeParse({ action, path: '/tmp/other.app' }).success).toBe(false)
    expect(commands.manageUsage.safeParse({ action, text: 'arbitrary' }).success).toBe(false)
  }
  expect(commands.manageUsage.safeParse({ action: 'https://example.invalid' }).success).toBe(false)
})

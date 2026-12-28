import { expect, it } from 'vitest'
import { commands } from './contracts'
import { servicePort, serviceAsset } from './service'
import { assetPath, routePath } from './site'
import { randomUUID } from 'node:crypto'

it('入口只接受同一个站点的路径，保留中文、查询串和片段', () => {
  expect(routePath('/目录?panel=1#top')).toBe('/%E7%9B%AE%E5%BD%95?panel=1#top')
  for (const path of [
    '//outside.invalid',
    'https://outside.invalid',
    '/../hidden',
    '/.git/config',
    '/%2e%2e/index.html',
    '/back\\slash',
    '/%00',
    '/%2fraw',
    '/%',
    '/a\nb',
  ]) {
    expect(() => routePath(path)).toThrow()
  }
  for (const file of [
    '.env',
    'node_modules/react/index.js',
    '.git/index',
    'a/../x',
    '/root',
    'a//b',
    'a\\b',
  ])
    expect(assetPath(file)).toBe(false)
})

it('仅允许用户明确授权的本机回环前端地址', () => {
  expect(servicePort('http://localhost:5173')).toEqual({ host: 'localhost', port: 5173 })
  expect(servicePort('http://[::1]:3000/')).toEqual({ host: '[::1]', port: 3000 })
  for (const uri of [
    'http://localhost:80',
    'http://127.0.0.1:65536',
    'https://localhost:3000',
    'http://127.1:3000',
    'http://localhost:3000/api',
    'http://outside.invalid:3000',
    'http://user@localhost:3000',
  ])
    expect(() => servicePort(uri)).toThrow()
  const input = {
    projectId: randomUUID(),
    versionId: randomUUID(),
    runId: randomUUID(),
    route: '/',
  }
  expect(
    commands.preview.safeParse({
      ...input,
      service: { origin: 'http://localhost:3000', approved: false },
    }).success,
  ).toBe(false)
})

it('限制服务资源路径与参数，允许 Vite 预构建的 React 依赖', () => {
  for (const path of [
    '/node_modules/.vite/deps/react.js?v=31a',
    '/node_modules/.vite/deps/react-dom_client.js?v=37fee',
    '/@vite/client',
    '/@vite/env',
    '/@react-refresh',
    '/src/main.jsx',
    '/style.css?t=100',
    '/img.svg?url',
  ])
    expect(serviceAsset(path), path).toBe(true)
  for (const path of [
    '/api/user.js',
    '/graphql/entry.js',
    '/@fs/secret.js',
    '/.env',
    '/node_modules/.vite/other.js',
    '/node_modules/.vite/deps/nested/asset.js',
    '/page.html',
    '/priv.js?raw',
    '/src/data.json',
    '//other.invalid/script.js',
  ])
    expect(serviceAsset(path), path).toBe(false)
})

import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, readFileSync, writeFileSync, symlinkSync, realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect, test, type ElectronApplication } from '@playwright/test'
import {
  authorize,
  expectBackground,
  launchBackground,
  logout,
  screenshot,
  pickFolder,
} from './support'

async function site(app: ElectronApplication) {
  return app.evaluate(async ({ BrowserWindow, WebContentsView }) => {
    const child = BrowserWindow.getAllWindows()[0]!.contentView.children.find(
      (v) => v instanceof WebContentsView && v.webContents.getURL().startsWith('viewpass-site:'),
    )
    if (!(child instanceof WebContentsView)) return null
    return {
      shown: child.getVisible(),
      bounds: child.getBounds(),
      url: child.webContents.getURL(),
      dom: await child.webContents.executeJavaScript(
        '({title:document.title,color:document.querySelector("h1")&&getComputedStyle(document.querySelector("h1")).color,heading:document.querySelector("h1")?.textContent,width:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth,bridge:"viewPass" in window,node:"process" in window||"require" in window})',
      ),
    }
  })
}

async function clickSite(app: ElectronApplication, name: string) {
  return app.evaluate(async ({ webContents }, name) => {
    const web = webContents
      .getAllWebContents()
      .find((web) => web.getURL().startsWith('viewpass-site:'))
    if (!web) return false
    return web.executeJavaScript(
      '(()=>{const button=[...document.querySelectorAll("button")].find(b=>b.textContent.trim()===' +
        JSON.stringify(name) +
        ');button?.click();return !!button})()',
    )
  }, name)
}
async function captureSite(app: ElectronApplication, name: string) {
  const dir = process.env.VIEWPASS_TEST_CAPTURES
  if (!dir) return
  const png = await app.evaluate(async ({ webContents }) => {
    const page = webContents
      .getAllWebContents()
      .find((w) => w.getURL().startsWith('viewpass-site:'))
    await page!.executeJavaScript(
      'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))',
    )
    return (await page!.capturePage())
      .resize({
        width: Math.round(await page!.executeJavaScript('innerWidth')),
      })
      .toPNG()
      .toString('base64')
  })
  writeFileSync(join(dir, name + '.png'), Buffer.from(png, 'base64'))
}

test('示例使用真实独立页面，两个路由和手机布局可交互，退出立即关闭', async () => {
  const app = await launchBackground(test.info().outputPath('profile'))
  try {
    const win = await app.firstWindow()
    await authorize(app, win, 'Tester', false, false)
    await win.getByRole('button', { name: '体验示例项目' }).click()
    await expect(win.getByRole('region', { name: '版本预览' })).toBeVisible()
    await expect
      .poll(() => site(app))
      .toMatchObject({
        shown: true,
        dom: { heading: '山野水彩插画课', bridge: false, node: false, overflow: false },
      })
    await expect(win.getByRole('button', { name: '通过并下一项' })).toBeEnabled()
    await screenshot(win, 'stage')
    await captureSite(app, 'course')
    expect(await clickSite(app, '查看课程')).toBe(true)
    await expect(win.getByRole('textbox', { name: '站内路径' })).toHaveValue('/courses/1')
    await expect
      .poll(() => site(app))
      .toMatchObject({ dom: { title: '山野水彩插画课 · 森屿学社' } })
    await expect(win.getByRole('button', { name: '通过并下一项' })).toBeDisabled()
    await win.getByLabel('手机 390 像素').click()
    await expect.poll(() => site(app)).toMatchObject({ dom: { width: 390, overflow: false } })
    expect(await clickSite(app, '预约试听')).toBe(true)
    await expect(win.getByRole('textbox', { name: '站内路径' })).toHaveValue(
      '/courses/1?panel=book',
    )
    await captureSite(app, 'phone-booking')
    expect(await clickSite(app, '提交预约')).toBe(true)
    await expect(win.getByRole('textbox', { name: '站内路径' })).toHaveValue(
      '/courses/1?panel=success',
    )
    await win.getByRole('button', { name: '课程目录 · 手机', exact: true }).click()
    await expect
      .poll(() => site(app))
      .toMatchObject({
        shown: true,
        dom: { width: 390, heading: '山野水彩插画课', title: '课程目录 · 森屿学社' },
      })
    await win.getByRole('button', { name: 'ChatGPT 账号与授权' }).click()
    await expect.poll(() => site(app)).toMatchObject({ shown: false })
    await win.keyboard.press('Escape')
    await expect.poll(() => site(app)).toMatchObject({ shown: true })
    await expectBackground(app)
    await logout(win)
    await expect.poll(() => site(app)).toBeNull()
  } finally {
    await app.close()
  }
})

test('T14 固定副本、服务版本校验、网络隔离、退出保留原服务', async () => {
  test.setTimeout(60000)
  const root = test.info().outputPath('website')
  mkdirSync(root, { recursive: true })
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', ...args],
      {
        cwd: root,
        encoding: 'utf8',
        env: { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', PATH: process.env.PATH },
      },
    ).trim()
  git('init', '-b', 'main')
  const localFile = join(root, 'index.html')
  const home = '<meta charset="utf-8"><h1>固定首页</h1><a href="/second.html">第二页</a>'
  writeFileSync(localFile, home)
  writeFileSync(join(root, 'second.html'), '<meta charset="utf-8"><h1>提交中的第二页</h1>')
  git('add', '.')
  git('commit', '-m', '两个页面')
  const sha = git('rev-parse', 'HEAD')
  writeFileSync(localFile, '<h1>尚未提交的内容</h1>')
  const requests: string[] = []
  const app = await launchBackground(test.info().outputPath('profile'))
  let closed = false
  const server = spawn(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      String.raw`
    import {createServer} from 'node:http'
    const server=createServer((req,res)=>{
      console.log(req.method+' '+req.url)
      res.setHeader('Content-Type','text/html; charset=utf-8')
      if(!req.url.startsWith('/observe'))res.setHeader('X-ViewPass-Commit',req.url.startsWith('/wrong')?'0'.repeat(40):process.argv[1])
      if(req.url.endsWith('.css')) {
        res.setHeader('Content-Type','text/css')
        return res.end('body{color:green}')
      }
      if (req.url==='/late'||req.url==='/incomplete') {
        const path=req.url==='/late'?'/wrong.css':'/observe.css'
        return res.end('<h1>延迟加载</h1><button onclick="const el=document.createElement(\'link\');el.rel=\'stylesheet\';el.href=\''+path+'\';document.head.append(el)">加载样式</button>')
      }
      const leak='http://127.0.0.1:'+server.address().port+'/not-approved'
      res.end('<h1>本机服务</h1><img src="'+leak+'"><script>fetch("/api/write",{method:"POST"}).catch(()=>{});window.open("/popup");</script>')
    })
    process.stdin.on('end',()=>{server.close();process.exit()})
    process.stdin.resume()
    server.listen(0,'127.0.0.1',()=>console.log(server.address().port))
  `,
      sha,
    ],
    { cwd: root, env: { PATH: process.env.PATH }, stdio: ['pipe', 'pipe', 'pipe'] },
  )
  try {
    const [data] = await once(server.stdout, 'data')
    const origin = 'http://127.0.0.1:' + Number(data.toString().trim())
    server.stdout.on('data', (chunk) => requests.push(...String(chunk).trim().split('\n')))
    const win = await app.firstWindow()
    await authorize(app, win, 'Site', false, false)
    await pickFolder(app, root)
    await win.getByRole('button', { name: '添加本地项目' }).click()
    await win.getByRole('button', { name: '创建版本' }).click()
    await win.getByRole('button', { name: '开始审查' }).click()
    await expect
      .poll(() => site(app))
      .toMatchObject({ shown: true, dom: { heading: '固定首页', bridge: false, node: false } })
    await win.getByRole('button', { name: '通过并下一项' }).click()
    await expect(win.getByText('已审 1/2')).toBeVisible()
    await expect
      .poll(() => site(app))
      .toMatchObject({ shown: true, dom: { heading: '提交中的第二页' } })
    await win.getByRole('button', { name: '撤销', exact: true }).click()
    await expect(win.getByText('已审 0/2')).toBeVisible()
    await expect(win.getByRole('textbox', { name: '站内路径' })).toHaveValue('/')
    await win.getByRole('button', { name: '连接本机服务' }).click()
    const dialog = win.getByRole('dialog')
    await dialog.getByRole('textbox', { name: '本机地址' }).fill(origin)
    await expect(dialog.getByRole('button', { name: '核对并连接' })).toBeDisabled()
    await dialog.getByRole('checkbox').click()
    await dialog.getByRole('button', { name: '核对并连接' }).click()
    await expect(win.getByText(/无法确认开发服务工作区/)).toBeVisible()
    expect(readFileSync(localFile, 'utf8')).toContain('尚未提交')
    expect(requests).toEqual([])
    writeFileSync(localFile, home)
    await win.getByRole('button', { name: '重新加载' }).click()
    await expect
      .poll(() => site(app))
      .toMatchObject({ shown: true, dom: { heading: '本机服务', node: false, bridge: false } })
    await expectBackground(app)
    // 页面已打开后工作区才变化，保存“通过”仍要重新检查。
    writeFileSync(localFile, '<h1>审查途中改变</h1>')
    await win.getByRole('button', { name: '通过并下一项' }).click()
    await expect(win.locator('.previewError')).toContainText('无法确认开发服务工作区')
    await expect(win.getByText('已审 0/2')).toBeVisible()
    expect(readFileSync(localFile, 'utf8')).toContain('审查途中改变')
    writeFileSync(localFile, home)
    await win.getByRole('button', { name: '重载记录' }).click()
    await expect(win.getByRole('button', { name: '通过并下一项' })).toBeEnabled()
    const address = win.getByRole('textbox', { name: '站内路径' })
    await address.fill('/observe')
    await address.press('Enter')
    await expect(win.getByText(/服务未提供提交标识/)).toBeVisible()
    for (const path of ['/incomplete', '/late']) {
      await address.fill(path)
      await address.press('Enter')
      await expect
        .poll(() => site(app))
        .toMatchObject({ shown: true, dom: { heading: '延迟加载' } })
      await expect(win.getByText(/服务未提供提交标识/)).toHaveCount(0)
      expect(await clickSite(app, '加载样式')).toBe(true)
      if (path === '/incomplete') await expect(win.getByText(/服务未提供提交标识/)).toBeVisible()
      else {
        await expect(win.getByText(/服务返回的版本与当前固定提交不符/)).toBeVisible()
        await expect.poll(() => site(app)).toBeNull()
      }
    }
    await address.fill('/wrong')
    await address.press('Enter')
    await expect(win.getByText(/服务返回的版本与当前固定提交不符/)).toBeVisible()
    expect(await site(app)).toBeNull()
    await expect
      .poll(() => requests)
      .toEqual([
        'GET /',
        'GET /',
        'GET /observe',
        'GET /incomplete',
        'GET /observe.css',
        'GET /late',
        'GET /wrong.css',
        'GET /wrong',
      ])
    await win.getByRole('button', { name: '项目列表' }).click()
    await expect(win.getByRole('heading', { name: '审查版本' })).toBeVisible()
    await app.close()
    closed = true
    expect(server.exitCode).toBeNull()
    expect((await fetch(origin)).status).toBe(200)
    expect(git('status', '--porcelain')).toEqual('')
  } finally {
    if (server.exitCode === null && server.signalCode === null) {
      const done = once(server, 'exit')
      server.kill('SIGTERM')
      await done
    }
    if (!closed) await app.close().catch(() => {})
  }
})

test('临时 React + Vite 项目可以加载优化依赖，未提供版本标识时只读', async () => {
  test.setTimeout(45000)
  const root = test.info().outputPath('vite-project')
  mkdirSync(join(root, 'node_modules'), { recursive: true })
  for (const name of ['react', 'react-dom']) {
    symlinkSync(resolve('apps/desktop/node_modules', name), join(root, 'node_modules', name), 'dir')
  }
  symlinkSync(
    join(realpathSync('apps/desktop/node_modules/react-dom'), '..', 'scheduler'),
    join(root, 'node_modules', 'scheduler'),
    'dir',
  )
  writeFileSync(join(root, '.gitignore'), 'node_modules/\n')
  writeFileSync(
    join(root, 'package.json'),
    JSON.stringify({
      type: 'module',
      name: 'site',
      scripts: { dev: 'vite' },
      dependencies: { react: '19', vite: '8' },
    }),
  )
  writeFileSync(
    join(root, 'index.html'),
    '<div id="app"></div><script type="module" src="/main.jsx"></script>',
  )
  writeFileSync(
    join(root, 'main.jsx'),
    "import './style.css';import React from 'react';import{createRoot}from'react-dom/client';createRoot(document.getElementById('app')).render(<h1>我的课程</h1>)",
  )
  writeFileSync(join(root, 'style.css'), 'h1{color:rgb(28, 80, 126)}')
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', ...args],
      {
        cwd: root,
        env: { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', PATH: process.env.PATH },
      },
    )
  git('init', '-b', 'main')
  git('add', '.')
  git('commit', '-m', '初始化课程页面')
  const app = await launchBackground(test.info().outputPath('profile'))
  const server = spawn(process.execPath, [resolve('tests/serve-vite.mjs')], {
    cwd: root,
    env: { PATH: process.env.PATH },
    stdio: ['pipe', 'pipe', 'inherit'],
  })
  try {
    const port = await Promise.race([
      once(server.stdout, 'data').then(([data]) => Number(data.toString().trim())),
      once(server, 'exit').then(() => {
        throw new Error('测试服务启动失败')
      }),
    ])
    const win = await app.firstWindow()
    await authorize(app, win, 'Vite', false, false)
    await pickFolder(app, root)
    await win.getByRole('button', { name: '添加本地项目' }).click()
    await win.getByRole('button', { name: '创建版本' }).click()
    await win.getByRole('button', { name: '开始审查' }).click()
    await expect(win.getByText(/这个入口需要编译/)).toBeVisible()
    await win.getByRole('button', { name: '连接本机服务' }).click()
    const dialog = win.getByRole('dialog')
    await dialog.getByRole('textbox', { name: '本机地址' }).fill('http://127.0.0.1:' + port)
    await dialog.getByRole('checkbox').click()
    await dialog.getByRole('button', { name: '核对并连接' }).click()
    await expect
      .poll(() => site(app), { timeout: 12000 })
      .toMatchObject({
        shown: true,
        dom: { heading: '我的课程', color: 'rgb(28, 80, 126)', bridge: false, node: false },
      })
    await expect(win.getByText(/服务未提供提交标识/)).toBeVisible()
    await expect(win.getByRole('button', { name: '确认通过' })).toBeDisabled()
    await expectBackground(app)
  } finally {
    if (server.exitCode === null && server.signalCode === null) {
      const done = once(server, 'exit')
      server.stdin.end()
      await done
    }
    await app.close()
  }
})

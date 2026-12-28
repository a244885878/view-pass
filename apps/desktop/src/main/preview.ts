import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { app, session, WebContentsView, type BrowserWindow } from 'electron'
import {
  builtInSite,
  commitSite,
  ProjectError,
  routePath,
  serviceSite,
  VersionMismatchError,
  type Projects,
  type Site,
} from '@viewpass/projects'
import type { Input, PreviewState, ReviewItem } from '@viewpass/projects/contracts'
import { channels } from '@viewpass/shared'

export const scheme = 'viewpass-site'
const tablet = { width: 768, height: 1024 }
const policy = [
  "default-src 'none'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  "connect-src 'none'",
  "worker-src 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "form-action 'none'",
  "base-uri 'self'",
].join('; ')

export function example() {
  return builtInSite(join(app.getAppPath(), 'out', 'example'))
}
function message(error: unknown) {
  return error instanceof ProjectError
    ? error.message
    : '无法打开此页面，请核对项目目录、版本与入口。'
}

interface Run {
  controller: AbortController
  input: Input<'preview'>
  state: PreviewState
  site?: Site
  view?: WebContentsView
  bounds: Input<'frame'>['bounds']
  tabletScale?: number
  preparingBackdrop?: boolean
  closeView?: () => void
}

export class Preview {
  private run?: Run
  constructor(
    private readonly win: BrowserWindow,
    private readonly sessionId: string,
    private readonly projects: Projects,
    private readonly guard: () => void,
  ) {}

  stop(id?: string) {
    const run = this.run
    if (!run || (id && id !== run.state.runId)) return null
    this.run = undefined
    run.controller.abort()
    run.closeView?.()
    return null
  }

  private publish(run: Run, next: Partial<PreviewState>) {
    if (run !== this.run || this.win.isDestroyed()) return
    run.state = { ...run.state, ...next }
    this.position(run)
    this.win.webContents.send(channels.preview, this.sessionId, run.state)
  }

  private fail(run: Run, error: unknown) {
    if (this.run !== run || run.state.status === 'error') return
    this.publish(run, { status: 'error', message: message(error), verified: false })
    run.controller.abort()
    run.closeView?.()
  }

  // 只取本次审查子视图的可见画面。切页、退出或视图失效时丢弃迟到的结果。
  async backdrop({ runId }: Input<'backdrop'>) {
    const run = this.run
    const view = run?.view
    if (!run || !view || run.state.runId !== runId) return null
    const route = run.state.route
    let active = true
    const current = () =>
      active &&
      this.run === run &&
      run.state.status === 'ready' &&
      run.state.route === route &&
      !view.webContents.isDestroyed() &&
      !!run.bounds &&
      (view.getVisible() || run.bounds.covered)
    if (!current()) return null
    // 若加载期间已打开浮层，隐藏的子视图还没有布局。只在可视区域外绘制首帧。
    const offscreen = !view.getVisible()
    const capture = async () => {
      if (offscreen) {
        run.preparingBackdrop = true
        this.position(run)
        await view.webContents.executeJavaScriptInIsolatedWorld(1001, [
          {
            code: 'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))',
          },
        ])
        if (!current()) return null
      }
      const image = await view.webContents.capturePage()
      if (!current() || image.isEmpty()) return null
      this.guard()
      return 'data:image/jpeg;base64,' + image.toJPEG(94).toString('base64')
    }

    // 页面无响应时也能打开设置、退出或处理受阻，超时只影响画面采集。
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      return await Promise.race([
        capture(),
        new Promise<null>((resolve) => {
          timer = setTimeout(resolve, 1200, null)
        }),
      ])
    } finally {
      active = false
      clearTimeout(timer)
      if (offscreen && run === this.run) {
        run.preparingBackdrop = false
        this.position(run)
      }
    }
  }

  frame({ runId, bounds }: Input<'frame'>) {
    if (this.run?.state.runId === runId) {
      this.run.bounds = bounds
      this.position(this.run)
    }
    return null
  }

  private position(run: Run) {
    const { view, bounds } = run
    if (!view || view.webContents.isDestroyed() || this.win.isDestroyed()) return
    if (
      !bounds ||
      !bounds.width ||
      !bounds.height ||
      bounds.y < 58 ||
      run.state.status === 'error'
    ) {
      view.setVisible(false)
      return
    }
    const { device, x, y, width, height } = bounds
    const rect = { x, y, width, height }
    const size = this.win.getContentBounds()
    if (rect.x + rect.width > size.width + 1 || rect.y + rect.height > size.height + 1) {
      view.setVisible(false)
      return
    }
    const show = run.state.status === 'ready' && (!bounds.covered || !!run.preparingBackdrop)
    if (show && bounds.covered) rect.x = -width - 1
    view.setVisible(show)
    view.setBounds(rect)
    if (run.state.status !== 'ready') return
    const web = view.webContents
    if (device === tablet.width) {
      const scale = Math.min(width / tablet.width, height / tablet.height, 1)
      if (scale === run.tabletScale) return
      web.setZoomFactor(1)
      // 固定网页布局视口，缩放只适配画布，避免移动端默认页面缩放改变 CSS 宽高。
      web.enableDeviceEmulation({
        screenPosition: 'desktop',
        screenSize: tablet,
        viewPosition: { x: 0, y: 0 },
        deviceScaleFactor: 0,
        viewSize: tablet,
        scale,
      })
      run.tabletScale = scale
    } else {
      if (run.tabletScale) web.disableDeviceEmulation()
      run.tabletScale = undefined
      web.setZoomFactor(device ? Math.min(1, width / device) : 1)
    }
  }

  // 审查记录由主进程写入。界面只能引用当前画面，不能自行声明页面已通过核对。
  async prove(key: Input<'openReview'>, item: ReviewItem, runId: string) {
    const run = this.run
    const page = run?.state
    const view = run?.view
    const web = view?.webContents
    const invalid = new ProjectError('当前画面与审查项不匹配或尚未就绪，请回到本项并重新核对。')
    if (!run || !view || !web || !page) throw invalid
    const check = () => {
      if (
        this.run !== run ||
        page !== run.state ||
        run.controller.signal.aborted ||
        key.projectId !== run.input.projectId ||
        key.versionId !== run.input.versionId ||
        page.runId !== runId ||
        page.status !== 'ready' ||
        !page.verified ||
        page.route !== item.route ||
        run.bounds?.device !== item.width ||
        run.bounds.covered ||
        web.isDestroyed() ||
        web.isLoadingMainFrame() ||
        !view.getVisible()
      )
        throw invalid
      const url = new URL(web.getURL())
      if (url.protocol !== scheme + ':' || url.pathname + url.search + url.hash !== item.route)
        throw invalid
    }
    check()
    try {
      await run.site?.verify?.()
    } catch (error) {
      this.fail(run, error)
      throw error
    }
    check()
    const actual = await web.executeJavaScriptInIsolatedWorld(1001, [
      {
        code: `document.body && !document.querySelector('vite-error-overlay') &&
        (document.body.innerText.trim() || document.body.querySelector('img,canvas,svg,video,input,button'))
        ? {width: window.innerWidth, height: window.innerHeight} : null`,
      },
    ])
    if (
      !actual ||
      Math.abs(actual.width - (item.width || run.bounds?.width || 0)) > 1 ||
      (item.width === tablet.width &&
        (actual.width !== tablet.width || actual.height !== tablet.height))
    )
      throw invalid
    return check
  }

  async start(input: Input<'preview'>) {
    this.stop()
    const { project, version } = this.projects.version(input)
    const builtIn = version.source.kind === 'example'
    const run: Run = {
      input,
      controller: new AbortController(),
      bounds: null,
      state: {
        runId: input.runId,
        route: input.route,
        status: 'loading',
        title: '',
        verified: false,
        source: builtIn ? 'example' : input.service ? 'service' : 'commit',
        routes: [],
        message: '',
      },
    }
    this.run = run
    this.publish(run, {})
    const signal = run.controller.signal
    try {
      if (builtIn) {
        const data = example()
        if (data.digest !== version.sha)
          throw new ProjectError('示例已经更新，请在项目列表打开新版示例。')
        run.site = data.site
      } else if (input.service) {
        run.site = await serviceSite(project, version, input.service.origin, signal)
      } else {
        run.site = await commitSite(project, version, signal)
      }
      signal.throwIfAborted()
      this.guard()
      const route = routePath(input.route || run.site.routes[0] || '/')
      this.publish(run, { route, routes: run.site.routes })
      await this.render(run, run.site)
    } catch (error) {
      this.fail(run, error)
    }
    return null
  }

  private async render(run: Run, site: Site) {
    const { signal } = run.controller
    const partition = randomUUID()
    const origin = scheme + '://' + partition
    const allowed = (url: string) => url.startsWith(origin + '/')
    const target = run.state.route.split('#')[0]
    const sandbox = session.fromPartition('review-' + partition, { cache: false })
    sandbox.setPermissionRequestHandler((_web, _permission, respond) => respond(false))
    sandbox.setPermissionCheckHandler(() => false)
    sandbox.setDevicePermissionHandler(() => false)
    sandbox.on('will-download', (event) => event.preventDefault())
    sandbox.webRequest.onBeforeRequest((details, respond) => {
      const local = allowed(details.url) && details.method === 'GET'
      respond({ cancel: signal.aborted || !local })
    })

    const view = new WebContentsView({
      webPreferences: {
        session: sandbox,
        nodeIntegration: false,
        sandbox: true,
        contextIsolation: true,
        webSecurity: true,
        disableDialogs: true,
        devTools: false,
        spellcheck: false,
        webviewTag: false,
        backgroundThrottling: false,
        autoplayPolicy: 'user-gesture-required',
      },
    })
    run.view = view
    const web = view.webContents
    view.setVisible(false)
    view.setBorderRadius(9)
    this.win.contentView.addChildView(view)
    web.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')
    web.setWindowOpenHandler(() => ({ action: 'deny' }))
    web.on('will-frame-navigate', (event) => {
      if (!event.isMainFrame || !allowed(event.url) || run.input.service) event.preventDefault()
    })
    web.on('will-redirect', (event) => event.preventDefault())
    web.on('will-prevent-unload', (event) => event.preventDefault())
    run.closeView = () => {
      run.closeView = undefined
      if (!web.isDestroyed()) view.setVisible(false)
      if (!this.win.isDestroyed()) this.win.contentView.removeChildView(view)
      if (!web.isDestroyed()) web.close({ waitForBeforeUnload: false })
      sandbox.protocol.unhandle(scheme)
      sandbox.webRequest.onBeforeRequest(null)
      sandbox.removeAllListeners('will-download')
      void sandbox.clearStorageData().catch(() => {})
      run.site = undefined
      run.view = undefined
    }
    let documentOK = false
    let verified = true
    let pending = 0
    let documentError: unknown
    let missing = false
    let navigation = 0
    const quality = () => ({
      verified: verified && !missing && !pending,
      message: missing
        ? '部分页面资源未能加载，此画面仅供查看。'
        : !verified
          ? '服务未提供提交标识，此画面仅供查看。'
          : pending
            ? '正在核对网页资源…'
            : '',
    })
    const refresh = () => {
      if (run.state.status !== 'ready') return
      const next = quality()
      if (run.state.verified !== next.verified || run.state.message !== next.message)
        this.publish(run, next)
    }
    sandbox.protocol.handle(scheme, async (request) => {
      if (signal.aborted || !allowed(request.url) || request.method !== 'GET')
        return new Response(null, { status: 403 })
      const route = request.url.slice(origin.length).split('#')[0]!
      const document =
        route === target ||
        request.headers.get('sec-fetch-dest') === 'document' ||
        (!run.input.service && (route.endsWith('/') || /\.html?(?:$|[?])/i.test(route)))
      const epoch = navigation
      pending++
      refresh()
      try {
        if (run.input.service && document && route !== target)
          return new Response(null, { status: 403 })
        const resource = await site.read(route, document)
        if (!resource) throw new ProjectError('所选版本中没有这个页面，请检查站内路径。')
        if (signal.aborted || this.run !== run) return new Response(null, { status: 410 })
        if (epoch === navigation) {
          if (document) documentOK = true
          verified &&= resource.verified
        }
        return new Response(new Uint8Array(resource.body), {
          headers: {
            'Content-Type': resource.type,
            'Cache-Control': 'no-store',
            'Content-Security-Policy': policy,
            'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'no-referrer',
            'X-DNS-Prefetch-Control': 'off',
          },
        })
      } catch (error) {
        if (epoch === navigation) {
          if (error instanceof VersionMismatchError) {
            // 先结束当前协议响应，再释放视图。延迟加载的样式与脚本也要核对版本。
            verified = false
            setImmediate(() => {
              if (epoch === navigation) this.fail(run, error)
            })
          }
          if (document) documentError = error
          else if (!route.endsWith('/favicon.ico')) missing = true
        }
        return new Response(null, { status: 404 })
      } finally {
        if (epoch === navigation) {
          pending--
          refresh()
        }
      }
    })
    web.on('did-start-navigation', (event) => {
      if (!event.isMainFrame || event.isSameDocument) return
      documentOK = missing = false
      pending = 0
      verified = true
      documentError = undefined
      navigation++
      this.publish(run, { status: 'loading', verified: false, message: '' })
    })
    web.on('did-navigate-in-page', (_event, url, main) => {
      if (main && allowed(url)) this.publish(run, { route: url.slice(origin.length) })
    })
    web.on('page-title-updated', (_event, title) =>
      this.publish(run, { title: title.slice(0, 120) }),
    )
    web.on('did-fail-load', (_event, code, _description, _url, main) => {
      if (main && code !== -3) this.fail(run, documentError)
    })
    web.on('render-process-gone', () =>
      this.fail(run, new ProjectError('预览进程已结束，请重新加载。')),
    )
    web.on('did-finish-load', () => {
      const epoch = navigation
      if (signal.aborted || web.isDestroyed()) return
      if (!documentOK || documentError || !allowed(web.getURL()))
        return this.fail(run, documentError)
      void web
        .executeJavaScriptInIsolatedWorld(1001, [
          {
            code: `new Promise(resolve => {
              const visible = () => !!document.body && !document.querySelector('vite-error-overlay') &&
                !!(document.body.innerText.trim() || document.body.querySelector('img,canvas,svg,video,input,button'))
              if (visible()) return resolve(true)
              const done = () => { observer.disconnect(); clearTimeout(timer); resolve(visible()) }
              const observer = new MutationObserver(() => { if (visible()) done() })
              const timer = setTimeout(done, 1800)
              observer.observe(document, { childList: true, subtree: true, characterData: true })
            })`,
          },
        ])
        .then(async (visible) => {
          if (signal.aborted || epoch !== navigation) return
          if (!visible)
            return this.fail(
              run,
              new ProjectError('没有检测到有效画面。请检查页面是否需要编译或依赖外部数据。'),
            )
          await site.verify?.()
          if (signal.aborted || epoch !== navigation || web.isDestroyed()) return
          this.guard()
          this.publish(run, {
            status: 'ready',
            route: web.getURL().slice(origin.length),
            ...quality(),
          })
        })
        .catch((e) => {
          if (epoch === navigation) this.fail(run, e)
        })
    })
    this.position(run)
    await web.loadURL(origin + run.state.route)
  }
}

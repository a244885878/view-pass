import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { app, clipboard, dialog, shell, type BrowserWindow } from 'electron'
import { ModelError, type AuthSession } from '@viewpass/auth'
import { Preview, example } from './preview'
import { AccountPreferences, ProjectError, Projects, Reviews } from '@viewpass/projects'
import {
  commands,
  type Reply,
  type Command,
  type Input,
  type Output,
} from '@viewpass/projects/contracts'

const usagePage = 'https://chatgpt.com/settings/usage'
const desktopApp = '/Applications/ChatGPT.app'
const hasChatGPTDesktop = () =>
  process.platform === 'darwin' && existsSync(join(desktopApp, 'Contents/Info.plist'))

type Handlers = { [K in Command]: (input: Input<K>) => Output[K] | Promise<Output[K]> }

function invoke<K extends Command>(handlers: Handlers, key: K, args: unknown) {
  const parsed = commands[key].safeParse(args)
  if (!parsed.success && key === 'copyVersionId') throw new ProjectError('无效的版本标识。')
  if (
    !parsed.success &&
    (key === 'setModel' ||
      key === 'modelCatalog' ||
      key === 'hasChatGPTDesktop' ||
      key === 'manageUsage')
  )
    throw new ProjectError('模型或用量请求无效。')
  if (!parsed.success)
    throw new ProjectError(
      key === 'review'
        ? '请检查入口名称、模块、站内路径和受阻原因。'
        : '请检查提交 ID、应用目录和名称。',
    )
  return handlers[key](parsed.data as Input<K>)
}

export function workspace(win: BrowserWindow, auth: AuthSession) {
  let current: { id: string; handlers: Handlers } | undefined
  let active: Preview | undefined
  win.webContents.on('did-start-navigation', (event) => {
    if (event.isMainFrame && !event.isSameDocument) active?.stop()
  })
  win.webContents.on('render-process-gone', () => active?.stop())
  win.once('close', () => active?.stop())
  function open(id: string) {
    const guard = () => auth.requireAccount(id)
    const { partition, signal } = guard()
    if (current?.id === id) return current.handlers
    const root = join(app.getPath('userData'), 'accounts', partition)
    const preferences = new AccountPreferences(root, guard)
    const projects = new Projects(root, signal, guard)
    const preview = new Preview(win, id, projects, guard)
    const reviews = new Reviews(root, projects, signal, guard, (key, item, runId) =>
      preview.prove(key, item, runId),
    )
    active = preview
    async function select() {
      const result = await dialog.showOpenDialog(win, {
        title: '选择本机 Git 项目',
        buttonLabel: '选择项目',
        properties: ['openDirectory'],
      })
      return result.canceled ? undefined : result.filePaths[0]
    }
    const handlers: Handlers = {
      modelCatalog: async () => {
        const preference = preferences.readModel()
        try {
          return { preference, items: await auth.models(id) }
        } catch (error) {
          if (error instanceof ModelError) return { preference, items: [], issue: error.message }
          throw error
        }
      },
      setModel: ({ revision, slug }) =>
        preferences.setModel(revision, slug === null ? null : auth.requireModel(id, slug)),
      hasChatGPTDesktop,
      manageUsage: async ({ action = 'web' }) => {
        // 所有地址均固定在主进程。浏览器接收链接只代表请求已发出，无法确认页面加载结果。
        if (action === 'copy') {
          await clipboard.writeText(usagePage).catch(() => {
            throw new ProjectError('用量链接复制失败，请重试。')
          })
        } else if (action === 'desktop') {
          if (!hasChatGPTDesktop() || (await shell.openPath(desktopApp).catch(() => 'error')))
            throw new ProjectError('无法打开 ChatGPT 客户端，请手动启动或使用网页版。')
        } else {
          await shell
            .openExternal(action === 'status' ? 'https://status.openai.com/' : usagePage)
            .catch(() => {
              throw new ProjectError('无法打开系统浏览器，请检查默认浏览器设置。')
            })
        }
        return null
      },
      preferences: () => preferences.read(),
      setPreference: (input) => preferences.set(input),
      list: () => projects.list(),
      progress: () => reviews.progress(),
      openReview: (key) => reviews.open(key),
      readReview: (key) => reviews.read(key),
      review: (input) => reviews.apply(input),
      example: () => projects.example(example().digest),
      preview: (input) => preview.start(input),
      backdrop: (input) => preview.backdrop(input),
      frame: (input) => preview.frame(input),
      stop: (input) => preview.stop(input.runId),
      choose: (input) => projects.choose(input, select),
      inspect: (input) => projects.inspect(input),
      copyVersionId: async (input) => {
        const value = projects.versionIdentifier(input)
        try {
          await clipboard.writeText(value)
        } catch {
          throw new ProjectError('无法写入系统剪贴板，请重试或手动复制。')
        }
        return null
      },
      create: (input) => projects.create(input),
      rename: (input) => projects.rename(input),
    }
    current = { id, handlers }
    signal.addEventListener(
      'abort',
      () => {
        preview.stop()
        if (active === preview) active = undefined
        if (current?.id === id) current = undefined
      },
      { once: true },
    )
    return handlers
  }

  return async (sessionId: unknown, action: unknown, args: unknown): Promise<Reply<unknown>> => {
    try {
      if (
        typeof sessionId !== 'string' ||
        typeof action !== 'string' ||
        !Object.hasOwn(commands, action)
      )
        throw new ProjectError('此操作不可用。')
      const handlers = open(sessionId)
      const value = await invoke(handlers, action as Command, args)
      auth.requireAccount(sessionId)
      return { ok: true, value }
    } catch (error) {
      return {
        ok: false,
        message:
          error instanceof ProjectError || error instanceof ModelError
            ? error.message
            : '当前操作未完成，请刷新工作台后重试。',
      }
    }
  }
}

import type { ElectronApplication, Page } from '@playwright/test'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { desktopExecutable } from '../apps/desktop/runtime'
import { join, resolve } from 'node:path'
import { _electron as electron, expect } from '@playwright/test'

const desktop = resolve('apps/desktop')

export function launchBackground(profile: string, root = desktop) {
  return electron.launch({
    executablePath: desktopExecutable(root),
    args: [root, '--user-data-dir=' + profile, '--start-hidden'],
    env: { ...process.env, VIEWPASS_TEST_BACKGROUND: '1' },
  })
}

export async function expectBackground(app: ElectronApplication) {
  expect(
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().map((win) => ({
        visible: win.isVisible(),
        focused: win.isFocused(),
        focusable: win.isFocusable(),
      })),
    ),
  ).toEqual([{ visible: false, focused: false, focusable: false }])
}

export async function authorize(
  app: ElectronApplication,
  win: Page,
  name: string,
  returning: boolean,
  plan: boolean,
  create = false,
  renewable = false,
) {
  const { privateKey, publicKey } = await generateKeyPair('RS256')
  const key = await exportJWK(publicKey)
  const clientId = 'oaiapp_' + name
  await app.evaluate(({ shell }) => {
    shell.openExternal = async (url) => {
      Reflect.set(globalThis, 'testURL', url)
    }
  })
  await win
    .getByRole('button', { name: create ? '使用其他账号或工作区' : '使用 ChatGPT 登录' })
    .click()
  await win.getByRole('button', { name: '前往浏览器' }).click()
  const readURL = () => app.evaluate(() => Reflect.get(globalThis, 'testURL') as string | undefined)
  await expect.poll(readURL).toBeTruthy()
  const auth = new URL((await readURL())!).searchParams
  expect(auth.get('client_id')).toBe(returning ? clientId : 'dynamic_agent_client')
  const idToken = await new SignJWT({
    nonce: auth.get('nonce'),
    name: '合成账号' + name,
    email: 'same@example.test',
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'demo' })
    .setIssuer('https://auth.openai.com')
    .setSubject('synthetic')
    .setAudience(clientId)
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(privateKey)
  await app.evaluate(
    ({ net }, { key, idToken, plan, renewable }) => {
      Reflect.deleteProperty(globalThis, 'testURL')
      net.fetch = async (url) => {
        switch (String(url)) {
          case 'https://auth.openai.com/api/accounts/oauth/token':
            return Response.json({
              id_token: idToken,
              access_token: plan ? 'synthetic-model-grant' : undefined,
              expires_in: 3600,
              token_type: 'Bearer',
              refresh_token: renewable ? 'offline-test' : undefined,
              scope: 'openid profile email' + (plan ? ' chatgpt.tokens.use.direct' : ''),
            })
          case 'https://auth.openai.com/.well-known/jwks.json':
            return Response.json({ keys: [{ ...key, kid: 'demo' }] })
          default:
            throw new Error('不允许其他网络请求')
        }
      }
    },
    { key, idToken, plan, renewable },
  )
  const callback = new URL(auth.get('redirect_uri')!)
  callback.searchParams.set('state', auth.get('state')!)
  callback.searchParams.set('code', 'synthetic')
  if (!returning) callback.searchParams.set('client_id', clientId)
  expect((await fetch(callback)).status).toBe(200)
  await expect(win.getByText('合成账号' + name)).toBeVisible()
  await expect(win.getByText(plan ? '套餐已授权' : '未授权套餐', { exact: true })).toBeVisible()
  await expect(win).toHaveTitle('ViewPass · 工作台')
  await expectBackground(app)
}

export async function logout(win: Page) {
  await win.getByRole('button', { name: '退出登录' }).click()
  await win.getByRole('dialog').getByRole('button', { name: '退出登录' }).click()
  await expect(win.getByRole('button', { name: '使用 ChatGPT 登录' })).toBeVisible()
  await expect(win.getByText(/合成账号/)).toHaveCount(0)
  await expect(win).toHaveTitle('ViewPass · 登录')
}

export async function screenshot(win: Page, name: string) {
  if (process.env.VIEWPASS_TEST_CAPTURES) {
    // 只在检查截图时等有限时长的界面动画结束，避免截图修改组件的动画状态。
    await win.evaluate(async () => {
      await document.fonts.ready
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      )
      await Promise.allSettled(
        document
          .getAnimations()
          .filter((a) => {
            const duration = a.effect?.getComputedTiming().endTime
            return a.playState === 'running' && typeof duration === 'number' && duration <= 800
          })
          .map((a) => a.finished),
      )
    })
    await win.screenshot({
      path: join(process.env.VIEWPASS_TEST_CAPTURES, name + '.png'),
      animations: 'allow',
      scale: 'css',
    })
  }
}

export async function pickFolder(app: ElectronApplication, path: string) {
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
  }, path)
}

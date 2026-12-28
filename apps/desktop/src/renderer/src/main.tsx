import { StrictMode, useRef, useState } from 'react'
import zhCN from 'antd/locale/zh_CN'
import { createRoot } from 'react-dom/client'
import { Button, ConfigProvider, Modal, Select, Popover } from 'antd'
import {
  ArrowUpRight,
  ChevronDown,
  CircleAlert,
  Info,
  SlidersHorizontal,
  LogOut,
  Settings,
  ShieldCheck,
} from 'lucide-react'
import type { AuthState, SignInIssue, SignedIn } from '@viewpass/shared'
import { cancel, connect, signIn, signOut, useSession } from './session'
import { Showcase } from './Showcase'
import { AccountSkeleton, SessionSkeleton } from './Loading'
import { SettingsDialog, type SettingsTab } from './workspace/SettingsDialog'
import { Library } from './workspace/Library'
import { PreviewLayerProvider, useDialog, useMenuAction } from './workspace/overlays'
import { version } from '../../../package.json'
import logo from '../../../resources/viewpass.svg'
import './style.css'

const messages: Record<SignInIssue, string> = {
  cancelled: '已取消登录，可以重新开始。',
  denied: '你已拒绝授权。如需进入工作台，请重新登录。',
  timeout: '本次登录已超时，请重新登录。',
  browser: '未能打开系统浏览器。请检查默认浏览器设置后重试。',
  listener: '无法接收浏览器回调。请检查本机网络权限后重试。',
  client: 'ChatGPT 无法识别当前注册。请重试或选择其他账号或工作区。',
  callback: '没有收到有效的授权信息，请重新登录。',
  network: '无法连接到 OpenAI，请检查网络后重试。',
  exchange: '未能完成授权，请在浏览器中重新登录。',
  identity: '身份验证未通过，请核对账号和工作区后重试。',
  storage: '无法读取或保存注册信息。请检查系统钥匙串和应用目录权限后重试。',
  cleanup:
    '当前窗口已锁定，本机凭据可能未清除，重启后可能恢复登录。请检查应用目录权限并在 ChatGPT 设置中断开连接。',
  expired: '登录已过期，请重新验证身份。',
  revocation: '已在本机退出，未能确认远端撤销。可前往 ChatGPT 设置断开应用连接。',
  unknown: '登录未完成，请重试。',
}

function Brand() {
  return (
    <div className="wordmark">
      <img width="36" height="36" src={logo} alt="" />
      ViewPass
    </div>
  )
}

function SignIn({ issue, accounts, recent }: Extract<AuthState, { status: 'signed-out' }>) {
  const [account, selectAccount] = useState(recent)
  const { value: target, show: chooseAccount, visibility, dismiss } = useDialog<number | null>()
  return (
    <>
      <h1>登录 ViewPass</h1>
      <p className="lead">使用 ChatGPT 账号进入前端审查工作台。</p>
      {issue && (
        <div role="status" className={issue === 'cancelled' ? 'notice' : 'notice error'}>
          {issue === 'cancelled' ? <Info size={16} /> : <CircleAlert size={16} />}
          {messages[issue]}
        </div>
      )}
      {accounts > 1 && (
        <Select
          virtual={false}
          aria-label="选择本机账号"
          className="accountSelect"
          value={account}
          onChange={selectAccount}
          options={Array.from({ length: accounts }, (_, i) => ({
            value: i,
            label: '本机账号 ' + (i + 1) + (recent === i ? ' · 最近使用' : ''),
          }))}
        />
      )}
      <Button className="signIn" block type="primary" onClick={() => chooseAccount(account)}>
        使用 ChatGPT 登录 <ArrowUpRight size={18} />
      </Button>
      {accounts > 0 && (
        <Button className="switch" block type="link" onClick={() => chooseAccount(null)}>
          使用其他账号或工作区
        </Button>
      )}
      <Modal
        {...visibility}
        title="使用 ChatGPT 登录 ViewPass"
        centered
        onCancel={() => dismiss()}
        onOk={() => {
          if (target !== undefined) dismiss(() => void signIn(target))
        }}
        okText="前往浏览器"
        cancelText="取消"
      >
        <p>
          ViewPass 通过开源应用注册流程请求身份、离线访问和 ChatGPT
          套餐使用权限。请在系统浏览器中核对并决定是否授权。
        </p>
        <p className="consentNote">
          会话凭据将由系统加密保存在本机，供下次打开时恢复。只要身份有效，即使没有套餐授权也能进入工作台。
        </p>
      </Modal>
      <p className="entryNote">
        <ShieldCheck size={17} />
        登录不会上传项目代码或截图，也不会调用 AI。
      </p>
      <details>
        <summary>
          登录会消耗 ChatGPT 额度吗？
          <ChevronDown size={15} />
        </summary>
        <p>不会。登录只会验证你的 ChatGPT 身份，不会发起 AI 分析或使用套餐额度。</p>
      </details>
    </>
  )
}

function Waiting() {
  return (
    <>
      <AccountSkeleton />
      <h1>等待 ChatGPT 授权</h1>
      <p className="lead">请在系统浏览器中完成登录。验证成功后，ViewPass 会自动打开工作台。</p>
      <Button block size="large" onClick={cancel}>
        取消登录
      </Button>
    </>
  )
}

function Workbench({
  session,
  requestLogout,
  confirming,
}: {
  session: SignedIn
  requestLogout: () => void
  confirming: boolean
}) {
  const settings = useDialog<SettingsTab>()
  const account = useDialog<true>()
  const accountButton = useRef<HTMLButtonElement>(null)
  function openModels() {
    account.dismiss(() => {
      // 触发弹窗的菜单项已随气泡隐藏，让 Modal 记录仍可见的焦点返回位置。
      accountButton.current?.focus({ preventScroll: true })
      settings.show('models')
    })
  }
  function openSettings() {
    account.dismiss(() => settings.show('general'))
  }
  useMenuAction('settings', openSettings)
  return (
    <main className="workbench">
      <title>ViewPass · 工作台</title>
      <header>
        <Brand />
        <div id="projectContext" />
        <Popover
          open={account.visibility.open}
          onOpenChange={(open) => (open ? account.show(true) : account.dismiss())}
          afterOpenChange={(open) => {
            if (!open && account.closing) account.visibility.afterClose()
          }}
          placement="bottomRight"
          trigger="click"
          content={
            <div className="accountDetails">
              <strong>{session.displayName}</strong>
              <p>本机账号 {session.account + 1} · 已验证身份</p>
              <p>{session.planGranted ? '已授权使用 ChatGPT 套餐' : '未授权使用套餐'}</p>
              <p className="accountNote">
                本版只在本机审查，不调用 AI，也不会创建 ChatGPT 或 Codex 对话。
              </p>
              <p className="accountNote">
                {session.persistent
                  ? '已加密保存会话，可在下次启动时恢复。'
                  : '系统加密存储不可用，关闭后需重新登录。'}
              </p>
              <Button block icon={<SlidersHorizontal size={15} />} onClick={openModels}>
                模型与用量
              </Button>
            </div>
          }
        >
          <button ref={accountButton} className="account" aria-label="ChatGPT 账号与授权">
            <span className="accountName">{session.displayName}</span>
            <span className="accountStatus">
              {session.planGranted ? '套餐已授权' : '未授权套餐'}
            </span>
            <ChevronDown size={15} />
          </button>
        </Popover>
        <Button
          type="text"
          aria-label="设置"
          title="设置"
          icon={<Settings size={18} />}
          onClick={openSettings}
        />
        <Button icon={<LogOut size={16} />} onClick={requestLogout}>
          退出登录
        </Button>
      </header>
      <Library
        sessionId={session.sessionId}
        obscured={!!(account.value || confirming || settings.value)}
      />
      {settings.value && (
        <SettingsDialog
          initialTab={settings.value}
          planGranted={session.planGranted}
          account={session.account}
          sessionId={session.sessionId}
          visibility={settings.visibility}
          close={() => settings.dismiss()}
        />
      )}
    </main>
  )
}

function App() {
  const view = useSession((state) => state.view)
  const logout = useDialog<string>()
  const confirming = view.status === 'signed-in' && logout.value === view.sessionId
  return (
    <>
      {view.status === 'signed-in' ? (
        <Workbench
          key={view.sessionId}
          session={view}
          confirming={confirming}
          requestLogout={() => logout.show(view.sessionId)}
        />
      ) : (
        <main className="login">
          <title>ViewPass · 登录</title>
          <section className="authSide" aria-label="登录">
            <Brand />
            <div className="loginForm" aria-live="polite">
              {(view.status === 'loading' ||
                view.status === 'restoring' ||
                view.status === 'signing-out') && (
                <SessionSkeleton signingOut={view.status === 'signing-out'} />
              )}
              {view.status === 'signed-out' && <SignIn {...view} />}
              {view.status === 'pending' && <Waiting />}
              {view.status === 'disconnected' && (
                <>
                  <h1>连接已中断</h1>
                  <p className="lead">请重新载入 ViewPass 桌面应用。</p>
                  <Button onClick={() => window.location.reload()}>重新载入</Button>
                </>
              )}
            </div>
            <p className="version">ViewPass {version} · 使用系统浏览器登录</p>
          </section>
          <Showcase />
        </main>
      )}
      {/* 退出立即锁定工作台，弹窗独立完成退场，不保留账号页面。 */}
      <Modal
        {...logout.visibility}
        open={confirming && logout.visibility.open}
        centered
        title="退出 ViewPass？"
        okText="退出登录"
        cancelText="取消"
        onOk={() => {
          if (!confirming || logout.closing) return
          logout.dismiss()
          void signOut(view.sessionId)
        }}
        onCancel={() => logout.dismiss()}
      >
        退出会清除本机登录凭据。项目和审查进度将保留在本机，重新登录同一账号即可继续。
      </Modal>
    </>
  )
}

connect()
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ConfigProvider
      locale={zhCN}
      theme={{ token: { colorPrimary: '#5649df', borderRadius: 8, fontFamily: 'inherit' } }}
    >
      <PreviewLayerProvider>
        <App />
      </PreviewLayerProvider>
    </ConfigProvider>
  </StrictMode>,
)

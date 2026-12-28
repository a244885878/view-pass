import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Button, ConfigProvider, Modal, Spin } from 'antd'
import {
  ArrowUpRight,
  ChevronDown,
  CircleAlert,
  FolderOpen,
  Info,
  LoaderCircle,
  LogOut,
  ShieldCheck,
} from 'lucide-react'
import type { AuthState, SignInIssue } from '@viewpass/shared'
import { cancel, connect, signIn, signOut, useSession } from './session'
import { Showcase } from './Showcase'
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
  expired: '登录已过期，请重新验证身份。',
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

function SignIn({ issue, hasRegistration }: Extract<AuthState, { status: 'signed-out' }>) {
  const [newAccount, chooseAccount] = useState<boolean | null>(null)
  function proceed() {
    if (newAccount === null) return
    chooseAccount(null)
    void signIn(newAccount)
  }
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
      <Button className="signIn" block type="primary" onClick={() => chooseAccount(false)}>
        使用 ChatGPT 登录 <ArrowUpRight size={18} />
      </Button>
      {hasRegistration && (
        <Button className="switch" block type="link" onClick={() => chooseAccount(true)}>
          使用其他账号或工作区
        </Button>
      )}
      <Modal
        open={newAccount !== null}
        title="使用 ChatGPT 登录 ViewPass"
        centered
        onCancel={() => chooseAccount(null)}
        onOk={proceed}
        okText="前往浏览器"
        cancelText="取消"
      >
        <p>
          ViewPass 通过开源应用注册流程请求身份、离线访问和 ChatGPT
          套餐使用权限。请在系统浏览器中核对并决定是否授权。
        </p>
        <p className="consentNote">本版只验证身份，不保存令牌，也不会调用 AI 或消耗套餐额度。</p>
      </Modal>
      <p className="entryNote">
        <ShieldCheck size={17} />
        本次仅验证身份，不会上传项目代码或截图。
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
      <div className="pendingIcon">
        <LoaderCircle size={24} />
      </div>
      <h1>等待 ChatGPT 授权</h1>
      <p className="lead">请在系统浏览器中完成登录。验证成功后，ViewPass 会自动打开工作台。</p>
      <Button block size="large" onClick={cancel}>
        取消登录
      </Button>
    </>
  )
}

function Workbench({ name }: { name: string }) {
  const [confirm, setConfirm] = useState(false)
  return (
    <main className="workbench">
      <title>ViewPass · 工作台</title>
      <header>
        <Brand />
        <span className="account" title={name}>
          {name}
        </span>
        <Button icon={<LogOut size={16} />} onClick={() => setConfirm(true)}>
          退出登录
        </Button>
      </header>
      <div className="empty">
        <div className="folder">
          <FolderOpen size={42} strokeWidth={1.5} />
        </div>
        <h1>还没有本地项目</h1>
        <p>已通过 ChatGPT 身份验证。添加项目功能将在后续版本开放。</p>
      </div>
      <Modal
        open={confirm}
        centered
        title="退出 ViewPass？"
        okText="退出登录"
        cancelText="取消"
        onOk={signOut}
        onCancel={() => setConfirm(false)}
      >
        退出后，需要重新登录才能进入工作台。
      </Modal>
    </main>
  )
}

function App() {
  const view = useSession((state) => state.view)
  if (view.status === 'signed-in') return <Workbench name={view.displayName} />
  return (
    <main className="login">
      <title>ViewPass · 登录</title>
      <section className="authSide" aria-label="登录">
        <Brand />
        <div className="loginForm" aria-live="polite">
          {view.status === 'loading' && <Spin aria-label="正在检查登录状态" />}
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
        <p className="version">ViewPass 0.1.0 · 使用系统浏览器登录</p>
      </section>
      <Showcase />
    </main>
  )
}

connect()
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ConfigProvider
      theme={{ token: { colorPrimary: '#5649df', borderRadius: 8, fontFamily: 'inherit' } }}
    >
      <App />
    </ConfigProvider>
  </StrictMode>,
)

# ViewPass

Review every state, one screen at a time.

ViewPass 是用于走查网页状态的桌面应用。v0.1.0 提供 ChatGPT 登录、空工作台和退出登录，先在 macOS 上验证。项目导入、网页预览、审查记录和 AI 协作仍在[开发排期](docs/roadmap.md)中。[交互原型](docs/prototype/index.html)只用于查看后续功能设计。

## 开发启动

使用 Node.js 24 和 pnpm 10.33.4。在仓库根目录执行以下命令。

```sh
pnpm install --frozen-lockfile
pnpm setup:electron
pnpm dev
```

首次安装需要下载对应平台的 Electron 运行时。此后可直接运行 `pnpm dev`。同一用户目录只允许一个实例，切换开发版和构建版前请退出原窗口。

## 登录和退出

1. 点击「使用 ChatGPT 登录」，核对请求的权限，再点「前往浏览器」。
2. 在系统浏览器选择 ChatGPT 账号和工作区，按页面提示完成授权。浏览器回到本机后，ViewPass 会检查身份并打开空工作台。
3. 从右上角退出登录。下次可沿用最近的注册关系，或选择「使用其他账号或工作区」。本版关闭应用后需重新登录。

按 [OpenAI 开源应用注册指引](https://developers.openai.com/siwc/token-sharing-open-source/sign-in)发起授权，权限范围与[官方 Electron 示例](https://developers.openai.com/cookbook/articles/sign-in-with-chatgpt)一致。注册会请求身份、离线访问和套餐使用权限。本版只使用已验证的身份，不调用推理服务，不上传项目文件和截图，不持久化任何令牌。仅有有效身份、未获套餐权限时也能进入工作台。

- 主进程仅在登录期间监听 `127.0.0.1` 上的临时端口。每次尝试有效期 10 分钟。取消、超时或失败后请从桌面应用重新发起，旧标签页的回调不再有效。
- 若浏览器报告 `invalid_client`，请关闭旧授权页，确认使用最新构建并重新发起。仍然报错时只记录错误类型和请求编号，不要共享完整授权链接或回调地址。
- 本机安装标识和最近一份经系统加密的注册信息保存在 Electron 用户数据目录的 `auth/` 下。退出只清除当前应用会话，系统浏览器的登录状态由浏览器管理。

## 工程结构

| 目录              | 职责                                                    |
| ----------------- | ------------------------------------------------------- |
| `apps/desktop`    | Electron 主进程、沙箱预加载桥、React 与 Ant Design 界面 |
| `packages/auth`   | OAuth 授权、回环回调、ID 令牌校验、会话锁定             |
| `packages/shared` | IPC 通道和可传入界面的状态类型                          |
| `tests`           | Playwright 桌面集成测试                                 |

## 构建和验证

| 命令            | 用途                                                   |
| --------------- | ------------------------------------------------------ |
| `pnpm check`    | 类型检查、ESLint、Prettier、Vitest 和生产构建          |
| `pnpm test:e2e` | 构建并启动隔离的 Electron 实例，测试结束后清理临时目录 |
| `pnpm build`    | 生成 `apps/desktop/out/` 下的本机运行文件              |
| `pnpm start`    | 启动已构建的桌面应用                                   |
| `pnpm format`   | 格式化工程代码，不修改原型和设计稿                     |

自动测试使用本机 HTTP 回环、临时测试密钥和合成身份。真实账号授权需单独在系统浏览器完成。当前构建不包含签名安装包。

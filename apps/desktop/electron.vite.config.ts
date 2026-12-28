import { randomBytes } from 'node:crypto'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

export default defineConfig(({ command }) => {
  const nonce = command === 'serve' ? randomBytes(16).toString('base64') : undefined
  return {
    main: { build: { externalizeDeps: false } },
    preload: {
      build: {
        externalizeDeps: false,
        rolldownOptions: { output: { format: 'cjs', entryFileNames: '[name].cjs' } },
      },
    },
    renderer: {
      server: { host: '127.0.0.1' },
      html: { cspNonce: nonce },
      plugins: [
        react(),
        {
          name: 'viewpass-dev-csp',
          apply: 'serve',
          transformIndexHtml(html) {
            return html
              .replace("script-src 'self'", `script-src 'self' 'nonce-${nonce}'`)
              .replace("connect-src 'none'", "connect-src 'self' ws://127.0.0.1:*")
          },
        },
      ],
    },
  }
})

import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { safeStorage } from 'electron'
import { AuthError, type RegistrationStore } from '@viewpass/auth'

function replaceFile(file: string, contents: string | Buffer) {
  const tmp = file + '.' + randomUUID()
  writeFileSync(tmp, contents, { flag: 'wx', mode: 0o600 })
  renameSync(tmp, file)
}

async function requireEncryption() {
  if (
    !(await safeStorage.isAsyncEncryptionAvailable()) ||
    (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')
  ) {
    throw new AuthError('storage')
  }
}

// 只记住最后一份注册关系。启动时不解密，不从文件恢复登录状态。
export function registrationStore(directory: string): RegistrationStore {
  const host = join(directory, 'host-id')
  const file = join(directory, 'registration.bin')
  return {
    hasRegistration: () => existsSync(file),
    hostId() {
      try {
        mkdirSync(directory, { recursive: true, mode: 0o700 })
        if (!existsSync(host)) replaceFile(host, 'urn:uuid:' + randomUUID())
        const id = readFileSync(host, 'utf8')
        if (!/^urn:uuid:[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/.test(id)) {
          throw new AuthError('storage')
        }
        return id
      } catch {
        throw new AuthError('storage')
      }
    },
    async load() {
      try {
        await requireEncryption()
        const { result } = await safeStorage.decryptStringAsync(readFileSync(file))
        const data: unknown = JSON.parse(result)
        if (
          !data ||
          typeof data !== 'object' ||
          !('clientId' in data) ||
          typeof data.clientId !== 'string' ||
          !data.clientId ||
          !('subject' in data) ||
          typeof data.subject !== 'string' ||
          !data.subject
        ) {
          throw new AuthError('storage')
        }
        return { clientId: data.clientId, subject: data.subject }
      } catch {
        throw new AuthError('storage')
      }
    },
    async save(registration, signal) {
      try {
        await requireEncryption()
        const data = await safeStorage.encryptStringAsync(JSON.stringify(registration))
        signal.throwIfAborted()
        replaceFile(file, data)
      } catch {
        throw new AuthError('storage')
      }
    },
  }
}

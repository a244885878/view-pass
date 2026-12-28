import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { safeStorage } from 'electron'
import {
  AuthError,
  isCredentials,
  isRegistration,
  partition,
  type RegistrationStore,
  type Registration,
} from '@viewpass/auth'

function replaceFile(file: string, contents: string | Buffer) {
  const tmp = file + '.' + randomUUID()
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  try {
    writeFileSync(tmp, contents, { flag: 'wx', mode: 0o600, flush: true })
    renameSync(tmp, file)
  } finally {
    rmSync(tmp, { force: true })
  }
}

async function protectedStorage() {
  return (
    (await safeStorage.isAsyncEncryptionAvailable()) &&
    (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text')
  )
}

async function read(file: string): Promise<unknown> {
  if (!(await protectedStorage())) throw new AuthError('storage')
  const { result } = await safeStorage.decryptStringAsync(readFileSync(file))
  return JSON.parse(result)
}

export function registrationStore(directory: string): RegistrationStore {
  const host = join(directory, 'host-id')
  const legacy = join(directory, 'registration.bin')
  const index = join(directory, 'profiles.bin')
  // 只含随机值。无需访问钥匙串或账号子目录也可单独取消自动恢复。
  const resume = join(directory, 'resume')
  const sessionFile = (account: Registration) =>
    join(directory, 'accounts', partition(account), 'session.bin')
  function hostId() {
    if (!existsSync(host)) replaceFile(host, 'urn:uuid:' + randomUUID())
    const id = readFileSync(host, 'utf8')
    if (!/^urn:uuid:[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/.test(id))
      throw new AuthError('storage')
    return id
  }
  return {
    hostId,
    async load() {
      if (!existsSync(index)) {
        if (!existsSync(legacy)) return { profiles: [], recent: null }
        // v0.1.0 只有注册信息，不能作为登录凭据。保留旧文件供回退。
        const registration = await read(legacy)
        if (!isRegistration(registration)) throw new AuthError('storage')
        return { profiles: [registration], recent: 0 }
      }
      const data = await read(index)
      if (
        !data ||
        typeof data !== 'object' ||
        !('version' in data) ||
        data.version !== 1 ||
        !('profiles' in data) ||
        !Array.isArray(data.profiles) ||
        !data.profiles.every(isRegistration) ||
        !('recent' in data) ||
        typeof data.recent !== 'number' ||
        !Number.isInteger(data.recent) ||
        !data.profiles[data.recent] ||
        !('host' in data) ||
        data.host !== hostId()
      )
        throw new AuthError('storage')
      return { profiles: data.profiles, recent: data.recent }
    },
    async read(account) {
      const file = sessionFile(account)
      if (!existsSync(resume) || !existsSync(file)) return
      const data = await read(file)
      if (
        !isCredentials(data) ||
        !('generation' in data) ||
        data.generation !== readFileSync(resume, 'utf8') ||
        partition(data) !== partition(account) ||
        !('host' in data) ||
        data.host !== hostId()
      )
        throw new AuthError('identity')
      return data
    },
    async save(accounts, identity, canCommit) {
      if (!(await protectedStorage())) return false
      const host = hostId()
      const generation = randomUUID()
      const {
        subject,
        clientId,
        idToken,
        key,
        verifiedAt,
        refreshToken,
        refreshAfter,
        planGranted,
      } = identity
      const [metadata, credentials] = await Promise.all([
        safeStorage.encryptStringAsync(JSON.stringify({ version: 1, host, ...accounts })),
        safeStorage.encryptStringAsync(
          JSON.stringify({
            host,
            generation,
            subject,
            clientId,
            idToken,
            key,
            verifiedAt,
            refreshToken,
            refreshAfter,
            planGranted,
          }),
        ),
      ])
      // 加密过程中可能已取消登录、退出或切换账号。落盘前再次检查，之后不再跨越异步边界。
      if (!canCommit()) return false
      replaceFile(index, metadata)
      replaceFile(sessionFile(identity), credentials)
      replaceFile(resume, generation)
      return true
    },
    disableResume() {
      rmSync(resume, { force: true })
    },
    clear(account) {
      const file = sessionFile(account)
      try {
        rmSync(file, { force: true })
      } catch {
        // 若目录不可写但文件仍属于当前用户，至少清空原凭据。
        writeFileSync(file, '', { flush: true, mode: 0o600 })
      }
    },
  }
}

import { randomUUID } from 'node:crypto'
import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import type { z } from 'zod'
import { ProjectError } from './git'

export class Records<T extends { id: string; revision: number }> {
  constructor(
    private readonly directory: string,
    private readonly schema: z.ZodType<T>,
    private readonly guard: () => void,
  ) {}

  private path(id: string) {
    if (id !== 'preferences' && id !== 'model' && !/^[a-f\d-]{36}$/.test(id))
      throw new ProjectError('记录标识无效。')
    return join(this.directory, id + '.json')
  }

  read(id: string) {
    this.guard()
    const file = this.path(id)
    if (!existsSync(file)) return null
    try {
      const value = this.schema.parse(JSON.parse(readFileSync(file, 'utf8')))
      if (value.id !== id) throw new Error()
      return value
    } catch {
      throw new ProjectError('本机记录无法完整读取。请检查目录权限或从备份恢复，原记录已保留。')
    }
  }

  all() {
    this.guard()
    if (!existsSync(this.directory)) return []
    return readdirSync(this.directory)
      .filter((file) => file.endsWith('.json'))
      .map((file) => this.read(file.slice(0, -5)))
      .filter((record): record is T => record !== null)
  }

  // 主进程是单写入方。只在提交完整修订时同步操作，校验与替换之间没有异步间隙。
  write(next: T) {
    const value = this.schema.parse(next)
    const file = this.path(value.id)
    const previous = this.read(value.id)
    if ((previous?.revision ?? 0) + 1 !== value.revision)
      throw new ProjectError('记录已更新，请刷新后重试。')
    const temporary = file + '.' + randomUUID()
    try {
      mkdirSync(this.directory, { recursive: true, mode: 0o700 })
      writeFileSync(temporary, JSON.stringify(value), { mode: 0o600, flush: true, flag: 'wx' })
      this.guard()
      renameSync(temporary, file)
      if (process.platform !== 'win32') {
        const dir = openSync(this.directory, 'r')
        try {
          fsyncSync(dir)
        } finally {
          closeSync(dir)
        }
      }
      return value
    } catch {
      throw new ProjectError('保存未能确认。请检查磁盘空间和目录权限，重新载入记录后再试。')
    } finally {
      rmSync(temporary, { force: true })
    }
  }
}

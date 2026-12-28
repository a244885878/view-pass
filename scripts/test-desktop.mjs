import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const output = mkdtempSync(join(tmpdir(), 'viewpass-test-'))
try {
  const cli = fileURLToPath(import.meta.resolve('@playwright/test/cli'))
  const result = spawnSync(
    process.execPath,
    [cli, 'test', ...process.argv.slice(2), '--output', output],
    {
      stdio: 'inherit',
    },
  )
  if (result.error) throw result.error
  process.exitCode = result.status ?? 1
} finally {
  rmSync(output, { recursive: true, force: true, maxRetries: 3 })
}

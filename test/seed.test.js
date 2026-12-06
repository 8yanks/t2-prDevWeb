import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const run = promisify(execFile)

test('npm run seed remplit la base sans doublons', { timeout: 20000 }, async t => {
  const folder = mkdtempSync(join(tmpdir(), 'seed-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const env = { ...process.env, DB_PATH: join(folder, 'demo.sqlite') }
  delete env.ADMIN_EMAIL
  delete env.ADMIN_PASSWORD

  await run(process.execPath, ['server/seed.js'], { env })
  await run(process.execPath, ['server/seed.js'], { env })

  const db = new DatabaseSync(env.DB_PATH)
  const count = table => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n
  assert.equal(count('users'), 2)
  assert.equal(count('ingredients'), 18)
  assert.equal(count('recipes'), 9)
  assert.equal(count('lists'), 1)
  assert.equal(count('favorites'), 1)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM recipes WHERE public = 0').get().n, 1)
  db.close()
})
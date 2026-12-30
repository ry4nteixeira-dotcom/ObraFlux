import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, expect, test } from 'vitest'

const script = fileURLToPath(new URL('./copy-prototypes.mjs', import.meta.url))
const built: string[] = []

afterEach(() => built.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })))

/** Uma pasta de protótipos e um dist de mentira. */
function folders() {
  const root = mkdtempSync(join(tmpdir(), 'prototypes-'))
  built.push(root)
  const source = join(root, 'source')
  const dist = join(root, 'dist')
  mkdirSync(join(source, 'fonts'), { recursive: true })
  mkdirSync(dist)
  writeFileSync(join(source, 'obra.html'), '<!doctype html>')
  writeFileSync(join(source, 'fonts', 'letra.woff2'), 'x')
  return { source, dist }
}

const copy = (...args: string[]) =>
  spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' })

test('copies the prototypes, with subfolders, into dist/prototipos', () => {
  const { source, dist } = folders()

  expect(copy(source, dist).status).toBe(0)
  expect(existsSync(join(dist, 'prototipos', 'obra.html'))).toBe(true)
  expect(existsSync(join(dist, 'prototipos', 'fonts', 'letra.woff2'))).toBe(true)
})

test('fails when there is no build, instead of creating a dist with only prototypes', () => {
  const { source, dist } = folders()
  rmSync(dist, { recursive: true })

  const result = copy(source, dist)

  expect(result.status).toBe(1)
  expect(existsSync(dist)).toBe(false)
})

test('fails when the prototypes folder is missing', () => {
  const { source, dist } = folders()
  rmSync(source, { recursive: true })

  expect(copy(source, dist).status).toBe(1)
})

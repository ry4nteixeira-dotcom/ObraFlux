import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, expect, test } from 'vitest'

const script = fileURLToPath(new URL('./check-bundle-size.mjs', import.meta.url))
const built: string[] = []

afterEach(() => built.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })))

/** Um dist de mentira. Bytes aleatórios não comprimem, então o tamanho é previsível. */
function dist(kilobytes: { entry?: number; preload?: number; lazy?: number }): string {
  const dir = mkdtempSync(join(tmpdir(), 'bundle-'))
  built.push(dir)
  mkdirSync(join(dir, 'assets'))
  for (const [name, size] of Object.entries(kilobytes)) {
    writeFileSync(join(dir, 'assets', `${name}.js`), randomBytes(size * 1000))
  }
  const tags = [
    kilobytes.entry && '<script type="module" crossorigin src="/assets/entry.js"></script>',
    kilobytes.preload && '<link rel="modulepreload" crossorigin href="/assets/preload.js">',
  ]
  writeFileSync(join(dir, 'index.html'), `<!doctype html><head>${tags.filter(Boolean).join('')}`)
  return dir
}

const check = (...args: string[]) =>
  spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' })

test('passes under the limit and says the size', () => {
  const result = check(dist({ entry: 50 }))

  expect(result.status).toBe(0)
  expect(result.stdout).toMatch(/50\.\d KB .*200 KB/)
})

test('fails above 200 KB compressed (RNF-15)', () => {
  expect(check(dist({ entry: 201 })).status).toBe(1)
})

test('fails above a smaller limit, proving the check works', () => {
  const result = check(dist({ entry: 50 }), '--limit-kb', '10')

  expect(result.status).toBe(1)
  expect(result.stderr).toContain('acima do limite de 10 KB')
})

test('counts what the page preloads together with the entry', () => {
  expect(check(dist({ entry: 120, preload: 120 })).status).toBe(1)
})

test('does not count what is only loaded on demand', () => {
  expect(check(dist({ entry: 50, lazy: 500 })).status).toBe(0)
})

test('fails when it finds no script, instead of passing on nothing', () => {
  expect(check(dist({ lazy: 1 })).status).toBe(1)
})

test('refuses a limit that is not a positive number', () => {
  expect(check(dist({ entry: 1 }), '--limit-kb', 'muito').status).toBe(1)
})

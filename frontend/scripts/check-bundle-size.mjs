// Falha quando o JavaScript do primeiro carregamento passa do limite, comprimido (RNF-15).
//
// Uso: node scripts/check-bundle-size.mjs [pasta do build] [--limit-kb 200]
// Conta o que o index.html carrega: o script de entrada e o que ele pré-carrega.
// O que só é carregado sob demanda fica de fora.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { gzipSync } from 'node:zlib'

const KB = 1000 // o mesmo "kB" que o Vite mostra

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { 'limit-kb': { type: 'string', default: '200' } },
})
const dist = positionals[0] ?? fileURLToPath(new URL('../dist', import.meta.url))
const limit = Number(values['limit-kb'])

function fail(message) {
  console.error(message)
  process.exit(1)
}

if (!(limit > 0)) fail('--limit-kb precisa ser um número maior que zero.')

const page = readFileSync(join(dist, 'index.html'), 'utf8')
const tags = [
  /<script\b[^>]*?\bsrc="([^"]+)"/g,
  /<link\b(?=[^>]*\brel="modulepreload")[^>]*?\bhref="([^"]+)"/g,
]
const files = new Set(tags.flatMap((tag) => [...page.matchAll(tag)].map((match) => match[1])))
if (files.size === 0) fail(`Nenhum script encontrado em ${join(dist, 'index.html')}.`)

let total = 0
for (const file of files) total += gzipSync(readFileSync(join(dist, file)), { level: 9 }).length

const size = `${(total / KB).toFixed(1)} KB comprimidos no primeiro carregamento`
if (total > limit * KB) fail(`${size}: acima do limite de ${limit} KB.`)
console.log(`${size} (limite: ${limit} KB).`)

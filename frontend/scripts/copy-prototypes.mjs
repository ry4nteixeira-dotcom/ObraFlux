// Põe os protótipos da Fase 1 no build, para serem vistos no site em /prototipos/.
// São públicos e só têm dados fictícios. Saem daqui quando as telas de verdade existirem.
//
// Uso: node scripts/copy-prototypes.mjs [pasta dos protótipos] [pasta do build]
import { cpSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = (path) => fileURLToPath(new URL(path, import.meta.url))
const [source = here('../../docs/telas/prototipos'), dist = here('../dist')] = process.argv.slice(2)

for (const folder of [source, dist]) {
  if (!existsSync(folder)) {
    console.error(`Pasta não encontrada: ${folder}`)
    process.exit(1)
  }
}

cpSync(source, join(dist, 'prototipos'), { recursive: true })
console.log('Protótipos copiados para dist/prototipos.')

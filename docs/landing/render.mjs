// Gera as imagens 3D da landing em landing/img/ (ver README.md).
// Cada imagem é a média de várias fotos com a luz em posições diferentes: sombra macia e cantos escurecidos.
import { mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

// esbuild e playwright não são do projeto: vêm da pasta de onde o script é chamado
const require = createRequire(`${process.cwd()}/`)
const { build } = require('esbuild')
const { chromium } = require('playwright')

const here = (path) => fileURLToPath(new URL(path, import.meta.url))
const only = process.argv.slice(2)
// as imagens grandes ganham uma versão com metade do tamanho, para o celular
const halved = ['maquete', 'parede', 'fundacao']

const bundle = await build({
  stdin: {
    resolveDir: here('.'),
    contents: `
      import * as THREE from '../../landing/vendor/three.min.js'
      import { isoCamera, frame, seeded } from '../../landing/maquete.js'
      import { scenes } from './cenas.js'
      window.names = Object.keys(scenes)
      window.render = async (name, samples) => {
        const { scene, width, height, box, azimuth, elevation } = scenes[name]()
        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
        renderer.setSize(width, height, false)
        renderer.shadowMap.enabled = true
        renderer.shadowMap.type = THREE.PCFShadowMap
        const camera = isoCamera(azimuth, elevation)
        frame(camera, box[0], box[1], width / height, 1.1)
        scene.add(new THREE.HemisphereLight('#ffffff', '#a9b2dc', 1.45))
        const sun = new THREE.DirectionalLight('#fff6e8', 1.75)
        const sky = new THREE.DirectionalLight('#e6eaff', 0.8)
        for (const light of [sun, sky]) {
          light.castShadow = true
          light.shadow.mapSize.set(2048, 2048)
          Object.assign(light.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 80 })
          light.shadow.bias = -0.0004
          light.shadow.normalBias = 0.02
          const target = new THREE.Object3D()
          target.position.set((box[0][0] + box[1][0]) / 2, 0, (box[0][2] + box[1][2]) / 2)
          light.target = target
          scene.add(light, target)
        }
        const random = seeded(41)
        const gl = renderer.getContext()
        const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight
        const pixels = new Uint8Array(w * h * 4), total = new Float32Array(w * h * 4)
        for (let i = 0; i < samples; i++) {
          const t = sun.target.position
          sun.position.set(t.x - 9 + (random() - 0.5) * 7, 18, t.z + 11 + (random() - 0.5) * 7)
          const angle = random() * Math.PI * 2, up = 0.35 + random() * 0.65, side = Math.sqrt(1 - up * up)
          sky.position.set(t.x + Math.cos(angle) * side * 24, up * 24, t.z + Math.sin(angle) * side * 24)
          renderer.render(scene, camera)
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
          for (let p = 0; p < pixels.length; p++) total[p] += pixels[p]
        }
        const canvas = document.createElement('canvas')
        canvas.width = w; canvas.height = h
        const context = canvas.getContext('2d')
        const image = context.createImageData(w, h)
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const from = ((h - 1 - y) * w + x) * 4, to = (y * w + x) * 4
          const alpha = total[from + 3] / samples
          for (let c = 0; c < 3; c++) image.data[to + c] = alpha ? Math.min(255, (total[from + c] / samples) * 255 / alpha) : 0
          // só a sombra (transparente) se apaga perto da borda, para o corte não aparecer
          const edge = Math.min(1, Math.min(x, w - 1 - x, y, h - 1 - y) / (w * 0.09))
          image.data[to + 3] = alpha < 200 ? alpha * edge : alpha
        }
        context.putImageData(image, 0, 0)
        renderer.dispose()
        renderer.forceContextLoss()
        const half = document.createElement('canvas')
        half.width = w / 2; half.height = h / 2
        const small = half.getContext('2d')
        small.imageSmoothingQuality = 'high'
        small.drawImage(canvas, 0, 0, half.width, half.height)
        return { data: canvas.toDataURL('image/webp', 0.86), half: half.toDataURL('image/webp', 0.86), width: w, height: h }
      }
    `,
  },
  bundle: true,
  format: 'iife',
  write: false,
})

const server = createServer((_, response) => response.end('<!doctype html><title>render</title>'))
await new Promise((resolve) => server.listen(0, resolve))
const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
)
const page = await browser.newPage()
page.on('pageerror', (error) => console.error(error.message))
await page.goto(`http://127.0.0.1:${server.address().port}/`)
await page.addScriptTag({ content: bundle.outputFiles[0].text })

mkdirSync(here('../../landing/img'), { recursive: true })
for (const name of await page.evaluate(() => window.names)) {
  if (only.length && !only.includes(name)) continue
  const samples = Number(process.env.SAMPLES ?? 64)
  const { data, half, width, height } = await page.evaluate(([n, s]) => window.render(n, s), [name, samples])
  const files = [[`${name}.webp`, data]]
  if (halved.includes(name)) files.push([`${name}-celular.webp`, half])
  for (const [file, url] of files) {
    const bytes = Buffer.from(url.split(',')[1], 'base64')
    writeFileSync(here(`../../landing/img/${file}`), bytes)
    console.log(`${file} (de ${width}x${height}) ${Math.round(bytes.length / 1024)} KB`)
  }
}
await browser.close()
server.close()

// A página de apresentação (Fase 14): estática, só com script próprio, servida aqui direto dos arquivos.
import { readFileSync } from 'node:fs'
import { extname } from 'node:path'
import { expect, test, type Page, type Route } from '@playwright/test'
import { expectAccessibleAndFitting } from './fitting'

const file = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url))
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
}

async function open(page: Page, before?: () => Promise<unknown>) {
  const problems: string[] = []
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()))
  // com os cabeçalhos que o Cloudflare Pages vai mandar, para a política valer aqui também
  const policy = /Content-Security-Policy: (.+)/.exec(file('landing/_headers').toString())![1]!
  await page.route('http://landing.test/**', (route) => {
    const path = new URL(route.request().url()).pathname.slice(1) || 'index.html'
    return route.fulfill({
      body: file(`landing/${path}`),
      contentType: TYPES[extname(path)],
      headers: { 'Content-Security-Policy': policy },
    })
  })
  await before?.()
  await page.goto('http://landing.test/')
  return problems
}

test('says what the product does, leads to the account and only runs its own scripts', async ({
  page,
}) => {
  const problems = await open(page)

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Veja a margem da obra antes de ela acabar',
  )
  await expect(page.getByRole('link', { name: 'Criar conta' }).first()).toHaveAttribute(
    'href',
    'https://obraflux.onrender.com/cadastrar',
  )
  await expect(page.getByText('dados fictícios')).toBeVisible()
  for (const script of await page.locator('script').all()) {
    expect(await script.getAttribute('src')).toMatch(/^(vendor\/)?[\w.]+\.js$/)
  }
  for (const image of await page.locator('img').all()) {
    await image.scrollIntoViewIfNeeded()
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).not.toBe(0)
    expect(await image.getAttribute('alt')).not.toBeNull()
  }
  expect(problems).toEqual([])
})

test('fits and is accessible from the small phone to the computer', async ({ page }) => {
  // parada: as entradas não podem deixar a auditoria medir texto pela metade
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page)
  await expectAccessibleAndFitting(page)
})

test('the layers move with the scroll on the computer, and stand still with reduced motion', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await open(page)
  const layer = page.locator('.layer-back')
  const position = () => layer.evaluate((element) => getComputedStyle(element).transform)
  const before = await position()
  await page.evaluate(() => window.scrollTo(0, 300))
  await expect.poll(position).not.toBe(before)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(position).toBe('none')
})

test('only downloads the 3D wall when it will move it', async ({ page }) => {
  const asked: string[] = []
  page.on('request', (request) => asked.push(new URL(request.url()).pathname))
  const toTheWall = () => page.locator('.wall').scrollIntoViewIfNeeded()

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page)
  await toTheWall()
  await expect(page.getByRole('img', { name: /Parede de cem blocos/ })).toBeVisible()
  expect(asked).not.toContain('/vendor/three.min.js')

  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const problems = await open(page)
  await toTheWall()
  // sem WebGL (alguns navegadores de teste) nada é baixado, e a imagem parada continua
  if (await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))) {
    await expect.poll(() => asked).toContain('/vendor/three.min.js')
  }
  expect(problems).toEqual([])
})

test('never hides the first screen after showing it, however late the script arrives', async ({
  page,
}) => {
  // anota se o botão, já visível, voltou a ficar transparente
  await page.addInitScript(() => {
    let shown = false
    const watch = () => {
      const actions = document.querySelector('.hero .actions')
      const painted = performance.getEntriesByType('paint').length > 0
      if (actions && painted) {
        const opacity = Number(getComputedStyle(actions).opacity)
        if (opacity > 0.9) shown = true
        else if (shown) document.documentElement.dataset.flashed = 'yes'
      }
      requestAnimationFrame(watch)
    }
    requestAnimationFrame(watch)
  })
  const late = async (route: Route) => {
    await new Promise((done) => setTimeout(done, 1200))
    await route.fallback()
  }
  await open(page, () => page.route('**/main.js', late))
  await page.waitForTimeout(500)
  await expect(page.locator('html')).not.toHaveAttribute('data-flashed', 'yes')
})

test('keeps the first screen readable with the text doubled', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page)
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  const cut = await page
    .locator('.hero-text *, .margin *')
    .evaluateAll((all) => all.filter((e) => e.getBoundingClientRect().right > innerWidth).length)
  expect(cut).toBe(0)
})

test('does not let a tall wall picture widen the page', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page)
  // no Firefox, o texto alternativo de uma foto ainda por chegar fica mais alto que a proporção
  const widths = await page.locator('.wall-view').evaluate((view) => {
    const before = view.getBoundingClientRect().width
    view.querySelector('img')!.style.height = '240px'
    return [before, view.getBoundingClientRect().width]
  })
  expect(widths[1]).toBe(widths[0])
})

test('the colors and sizes are the same as in the product', () => {
  expect(file('landing/tokens.css').toString()).toBe(
    file('docs/telas/prototipos/tokens.css').toString(),
  )
})

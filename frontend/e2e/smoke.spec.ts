import { expect, test, type Page } from '@playwright/test'
import { accessibilityProblems } from './accessibility'

const WIDTHS = [320, 360, 768, 1280] // RNF-05
const ME = '**/api/v1/me'
const FAILURE = {
  status: 500,
  contentType: 'application/problem+json',
  body: JSON.stringify({ code: 'internal_error', request_id: '0123456789' }),
}
/** Erros da página. O 401 de quem ainda não entrou é resposta esperada. */
function watch(page: Page) {
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('console', (message) => {
    const expected = message.location().url.endsWith('/api/v1/me')
    if (message.type() === 'error' && !expected) problems.push(message.text())
  })
  return problems
}

async function expectAccessibleAndFitting(page: Page) {
  expect(await accessibilityProblems(page)).toEqual([])
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow, 'a página não pode rolar para os lados').toBeLessThanOrEqual(0)
}

test('the built page talks to the real API under the content security policy', async ({ page }) => {
  const problems = watch(page)

  await page.goto('/')

  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR')
  expect(await page.evaluate(() => document.fonts.check('16px Archivo'))).toBe(true)
  expect(problems).toEqual([])
})

test('works with reduced motion, without animations', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })

  await page.goto('/')

  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible()
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0)
})

test('the published prototypes work under the content security policy', async ({ page }) => {
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('requestfailed', (request) => problems.push(request.url()))
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) {
      problems.push(message.text())
    }
  })

  await page.goto('/prototipos/obra.html')

  // a Régua é desenhada por script e a fonte vem do próprio site
  await expect(page.getByText('Atenção: custo 19 pontos à frente do progresso')).toBeVisible()
  expect(await page.evaluate(() => document.fonts.check('16px Archivo'))).toBe(true)
  await expectAccessibleAndFitting(page)
  expect(problems).toEqual([])
})

test('the direction sample measures again when the progress is saved', async ({ page }) => {
  await page.goto('/prototipos/amostra.html')
  const sample = page.locator('#experimento')
  await expect(sample).toContainText('Atenção: custo 19 pontos à frente do progresso')

  await page.getByLabel('Quanto da alvenaria está feito, em %').fill('50')
  await page.getByRole('button', { name: 'Salvar progresso' }).click()

  // 59% do custo contra 50% do serviço: 9 pontos não pedem atenção (RN-26)
  await expect(sample).toContainText('Custo 9 pontos à frente do progresso')
  await expect(sample).not.toContainText('Atenção')
  await expectAccessibleAndFitting(page)
})

for (const width of WIDTHS) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height: 800 } })

    test('the sign-in screen', async ({ page }) => {
      await page.goto('/')
      await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible()
      await expectAccessibleAndFitting(page)
    })

    test('loading, with the waking-up notice', async ({ page }) => {
      await page.clock.install()
      await page.route(ME, () => {}) // nunca responde
      await page.goto('/')
      await expect(page.getByRole('status')).toContainText('Carregando')
      // a tela liga o temporizador logo depois de aparecer: adianta o relógio até ele existir
      await expect(async () => {
        await page.clock.runFor(5_000)
        await expect(page.getByRole('status')).toContainText('pode estar acordando', {
          timeout: 500,
        })
      }).toPass()
      // o axe usa temporizadores próprios, que precisam voltar a andar
      await page.clock.resume()
      await expectAccessibleAndFitting(page)
    })

    test('error, and trying again with the keyboard', async ({ page }) => {
      await page.route(ME, (route) => route.fulfill(FAILURE), { times: 1 })
      await page.goto('/')
      await expect(page.getByRole('alert')).toContainText('Código 0123456789')
      await expectAccessibleAndFitting(page)

      const retry = page.getByRole('button', { name: 'Tentar de novo' })
      await page.keyboard.press('Tab') // a marca
      await page.keyboard.press('Tab')
      await expect(retry).toBeFocused()
      await page.keyboard.press('Enter')

      await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible()
    })
  })
}

test('the pattern prototypes are accessible and fit the screen', async ({ page }) => {
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('requestfailed', (request) => problems.push(request.url()))
  const names = [
    'componentes',
    'navegacao',
    'padrao-lista',
    'padrao-formulario',
    'padrao-detalhe',
    'padrao-dialogo',
  ]

  for (const width of [320, 768]) {
    await page.setViewportSize({ width, height: 800 })
    for (const name of names) {
      await page.goto(`/prototipos/${name}.html`)
      await expectAccessibleAndFitting(page)
    }
  }
  expect(problems).toEqual([])
})

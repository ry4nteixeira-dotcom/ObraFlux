// As telas-chave da Fase 1 (protótipos): cada situação cabe na tela, é acessível e faz o que promete.
// Os protótipos não são código do produto, mas ficam no site e a Fase 1 depende deles.
import { expect, test, type Page } from '@playwright/test'
import { accessibilityProblems } from './accessibility'

const SCREENS: Record<string, string[]> = {
  painel: [
    'atencao',
    'em-dia',
    'vazia',
    'muitas',
    'sem-saldo',
    'carregando',
    'erro',
    'atencao&papel=gestor',
    'atencao&papel=campo',
  ],
  proposta: [
    'aberta',
    'aceita',
    'recusada',
    'vencida',
    'substituida',
    'supressao',
    'encerrada',
    'grande',
    'carregando',
    'nao-encontrada',
  ],
  editor: ['rascunho', 'novo', 'invalido', 'enviado', 'carregando', 'erro', 'sem-acesso'],
  hoje: ['normal', 'salvo', 'limite', 'outra-obra', 'sem-equipe', 'grande', 'pausada', 'sem-obra'],
}

test.use({ contextOptions: { reducedMotion: 'reduce' } })

function watch(page: Page) {
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('requestfailed', (request) => problems.push(request.url()))
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) {
      problems.push(message.text())
    }
  })
  return problems
}

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

async function expectAccessible(page: Page, where: string) {
  expect(await accessibilityProblems(page), where).toEqual([])
}

const open = (page: Page, screen: string, situation: string) =>
  page.goto(`/prototipos/${screen}.html#situacao=${situation}`)

// o diálogo de recusa tem um campo com o mesmo rótulo; a busca por papel só vê o que está na tela
const nameField = (page: Page) => page.getByRole('textbox', { name: 'Nome completo' })

for (const [name, situations] of Object.entries(SCREENS)) {
  for (const version of ['a', 'b']) {
    test(`${name}-${version}: every situation fits and is accessible`, async ({
      page,
      browserName,
    }) => {
      const problems = watch(page)
      for (const situation of situations) {
        // alta o bastante para a barra presa ao pé não cobrir um alvo no instante da medida
        await page.setViewportSize({ width: 320, height: 5000 })
        await page.goto('about:blank')
        await open(page, `${name}-${version}`, situation)
        // a leitura do axe é a mesma nos três; a largura de cada texto é que muda de um para outro
        if (browserName === 'chromium') await expectAccessible(page, situation)
        for (const width of [320, 360, 768, 1280]) {
          await page.setViewportSize({ width, height: 5000 })
          expect(await overflow(page), `${situation} em ${width} px`).toBeLessThanOrEqual(0)
        }
      }
      expect(problems).toEqual([])
    })
  }
}

test('the panel lists attention first, then the lowest margin (RN-44)', async ({ page }) => {
  await open(page, 'painel-a', 'atencao')
  const names = page.locator('.work-row h3')
  const byAttention = ['Loja', 'Reforma', 'Telhado', 'Cozinha', 'Casa', 'Área', 'Muro']
  expect((await names.allTextContents()).map((name) => name.split(' ')[0])).toEqual(byAttention)

  await page.getByText('Menor margem').click()

  const byMargin = ['Cozinha', 'Loja', 'Reforma', 'Telhado', 'Casa', 'Área', 'Muro']
  await expect
    .poll(async () => (await names.allTextContents()).map((name) => name.split(' ')[0]))
    .toEqual(byMargin)
})

test('the manager does not see the cash nor what is not of a project (RN-44)', async ({ page }) => {
  await open(page, 'painel-a', 'atencao&papel=gestor')

  await expect(page.getByText('Contas vencidas')).toBeVisible()
  await expect(page.getByText('Caixa dos próximos 30 dias')).toBeHidden()
  await expect(page.getByText('Aluguel do escritório')).toHaveCount(0)
  await expect(page.getByText('A receber', { exact: true })).toHaveCount(0)
})

for (const version of ['a', 'b']) {
  test(`proposta-${version}: accepting asks for the name and never shows cost`, async ({
    page,
  }) => {
    await open(page, `proposta-${version}`, 'aberta')
    // RN-08: nem no texto, nem escondido no documento
    expect(await page.content()).not.toMatch(/custo|markup|margem|lucro/i)

    await page.getByRole('button', { name: 'Aceitar proposta' }).click()
    await expect(page.getByText('Escreva seu nome completo.')).toBeVisible()
    await expect(nameField(page)).toBeFocused()

    await nameField(page).fill('Marina Costa')
    await page.getByRole('button', { name: 'Aceitar proposta' }).click()
    await expect(page.getByText('Aceita em 27/11/2026, às 14:32')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Aceitar proposta' })).toBeHidden()
    await expectAccessible(page, 'depois do aceite')
  })

  test(`proposta-${version}: a failure keeps the name that was typed`, async ({ page }) => {
    await open(page, `proposta-${version}`, 'falha')
    await nameField(page).fill('Marina Costa')

    await page.getByRole('button', { name: 'Aceitar proposta' }).click()

    await expect(page.getByText('Não foi possível registrar.')).toBeVisible()
    await expect(nameField(page)).toHaveValue('Marina Costa')
  })
}

test('the editor calculates like the reference scenario (RN-01, RN-02, RN-28)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await open(page, 'editor-a', 'rascunho')
  const price = page.getByLabel('Preço e margem')
  await expect(price).toContainText('R$\u00a08.200,00')
  await expect(price).toContainText('24,39%')

  await page.getByLabel('Desconto').fill('0,00')
  await expect(price).toContainText('R$\u00a08.266,46')
  await expect(price).toContainText('25,00%')

  await page.getByLabel('Markup').fill('30')
  await expect(page.getByLabel('Margem desejada')).toHaveValue('23,08')
})

test('the budget is filled in with the keyboard alone', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await open(page, 'editor-a', 'rascunho')

  await page.getByLabel('Quantidade de Mão de obra de pedreiro').focus()
  await page.keyboard.press('Enter') // na última linha da etapa, cria um item
  await page.keyboard.type('Andaime')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await page.keyboard.type('2')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await page.keyboard.type('150,00')

  await expect(page.getByLabel('Preço e margem')).toContainText('R$\u00a06.500,00')
})

test('the item panel of the phone is accessible and gives the focus back', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 })
  await open(page, 'editor-a', 'rascunho')
  await page.getByRole('button', { name: /Mão de obra de pedreiro/ }).click()
  await expect(page.getByLabel('Custo unitário')).toHaveValue('200,00')
  await expectAccessible(page, 'painel do item')

  await page.keyboard.press('Escape')

  await expect(page.getByRole('button', { name: /Mão de obra de pedreiro/ })).toBeFocused()
})

test('the split between cost and profit follows the pointer', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await open(page, 'editor-b', 'rascunho')
  const bar = (await page.locator('#divisa').boundingBox())!

  await page.mouse.move(bar.x + bar.width * 0.75, bar.y + bar.height / 2)
  await page.mouse.down()
  await page.mouse.move(bar.x + bar.width * 0.6, bar.y + bar.height / 2, { steps: 5 })
  await page.mouse.up()

  // o custo ocupa 60% da barra: sobram 40%
  await expect(page.locator('[data-out="effective"]').first()).toHaveText(/^(39,9|40,0)\d%$/)
})

for (const version of ['a', 'b']) {
  test(`hoje-${version}: no money, and the tape informs the progress`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 })
    await open(page, `hoje-${version}`, 'normal')
    expect(await page.content()).not.toMatch(/R\$|custo|valor|preço/i)

    const tape = page.locator('.ruler-scale').first()
    await tape.scrollIntoViewIfNeeded()
    const box = (await tape.boundingBox())!
    await page.mouse.move(box.x + box.width * 0.4, box.y + 20)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.6, box.y + 20, { steps: 5 })
    await page.mouse.up()
    await expect(page.getByLabel('Progresso de Alvenaria')).toHaveValue('60')
    await expect(page.getByText('Estava em 40%, em 27/12/2026')).toBeVisible()

    await page.getByLabel('Progresso de Alvenaria').press('ArrowLeft')
    await expect(page.getByLabel('Progresso de Alvenaria')).toHaveValue('59')

    await page.getByRole('button', { name: 'Salvar o dia' }).click()
    await expect(page.getByText('Salvo às 16:42')).toBeVisible()
  })
}

test('nobody goes beyond a day and a half in the same project (RN-20)', async ({ page }) => {
  await open(page, 'hoje-b', 'normal')
  const more = page.getByRole('button', { name: 'Somar meia diária a João Pereira' })

  for (let half = 0; half < 3; half++) await more.first().click()

  await expect(more.first()).toBeDisabled()
  await expect(page.locator('#resumo')).toHaveText('1,5 diárias')
})

test('losing the connection keeps what was marked (RNF-12)', async ({ page }) => {
  await open(page, 'hoje-a', 'sem-internet')
  await page.getByRole('button', { name: 'Todos com 1 diária' }).click()

  await page.getByRole('button', { name: 'Salvar o dia' }).click()

  await expect(page.getByText('Sem conexão: o dia não foi salvo.')).toBeVisible()
  await expect(page.locator('#resumo')).toHaveText('3 diárias')
  await expect(page.getByRole('button', { name: 'Salvar o dia' })).toBeEnabled()
})

test('a page change waits for the whole new page', async ({ page, browserName }) => {
  await page.addInitScript(() => {
    addEventListener('pagereveal', (event) => {
      const waits = document.createElement('script').blocking?.supports('render') ?? false
      document.documentElement.dataset.reveal = [
        'viewTransition' in event && event.viewTransition ? 'moved' : 'cut',
        waits && document.readyState === 'loading' ? 'halfway' : 'complete',
      ].join(' ')
    })
  })
  const pages = ['index', 'painel-a', 'painel-b', 'obra', 'editor-a', 'editor-b', 'proposta-a']
  await page.goto(`/prototipos/${pages[0]}.html`)

  for (const name of [...pages.slice(1), 'proposta-b', 'hoje-a', 'hoje-b', 'amostra', 'index']) {
    await page.evaluate((url) => location.assign(url), `/prototipos/${name}.html`)
    await page.waitForURL(`**/${name}.html`)
    const root = page.locator('html')
    if (browserName === 'chromium') {
      await expect(root, name).toHaveAttribute('data-reveal', 'moved complete')
    } else {
      // os outros podem não ter a troca animada, mas nenhum começa com a página pela metade
      await expect(root, name).not.toHaveAttribute('data-reveal', /halfway/)
    }
  }
})

test('with reduced motion nothing moves by itself', async ({ page }) => {
  for (const screen of ['painel-a', 'painel-b', 'obra', 'hoje-a', 'proposta-a']) {
    await page.goto(`/prototipos/${screen}.html`)
    // trocar de cor ou de transparência continua valendo, inclusive na troca de página; deslocar,
    // recortar e esticar, não
    const moving = await page.evaluate(() =>
      document
        .getAnimations()
        .map((move) => {
          const { effect } = move
          const target = effect instanceof KeyframeEffect ? effect.target : null
          const name =
            move instanceof CSSTransition
              ? move.transitionProperty
              : move instanceof CSSAnimation
                ? move.animationName
                : 'script'
          return `${name} em .${target?.getAttribute('class') ?? '?'}`
        })
        .filter(
          (text) =>
            !/^(background-color|color|opacity|border-|-ua-view-transition-fade|-ua-mix-blend)/.test(
              text,
            ),
        ),
    )
    expect(moving, screen).toEqual([])
  }
})

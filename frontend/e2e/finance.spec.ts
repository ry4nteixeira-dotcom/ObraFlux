// Fase 6, contra a API e o banco de verdade: parcelas, contas, baixa e caixa (RF-15, RF-16, RF-27, RF-36).
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { expectAccessibleAndFitting } from './fitting'
import { invited, referenceProject, signUpConfirmed } from './people'

const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toLocaleDateString('sv-SE', {
    timeZone: 'America/Sao_Paulo',
  })

test('from the accepted total to installments, a paid bill and the cash balance', async ({
  page,
}) => {
  const send = await signUpConfirmed(page)
  const project = await referenceProject(send)
  await page.goto(`/obras/${project.id}/aditivos`)
  await page.getByRole('link', { name: 'Reforma do apartamento 302' }).click()

  await page.getByRole('button', { name: 'Gerar parcelas' }).click()
  const dialog = page.getByRole('dialog', { name: 'Gerar as parcelas' })
  await dialog.getByRole('textbox', { name: 'Parcelas' }).fill('3')
  await expect(dialog.getByText(/1 de R\$\s2\.733,34 e 2 de R\$\s2\.733,33/)).toBeVisible()
  await dialog.getByRole('button', { name: 'Gerar parcelas' }).click()

  // cai nos lançamentos da obra, com as três
  await expect(page.getByText('+\u00a0R$\u00a02.733,34')).toBeVisible()
  await expect(page.getByText('+\u00a0R$\u00a02.733,33')).toHaveCount(2)
  await page.getByRole('link', { name: 'Lançar custo' }).click()
  await page.getByLabel('Descrição').fill('Material de alvenaria')
  await page.getByLabel('Valor total').fill('1.300')
  await page.getByLabel('Etapa').selectOption('Alvenaria')
  await expectAccessibleAndFitting(page)
  await page.getByRole('button', { name: 'Lançar conta a pagar' }).click()
  await page.getByRole('button', { name: 'Dar baixa em Material de alvenaria' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Dar baixa' }).click()
  await expect(page.getByText(/^Pago em/)).toBeVisible()
  await expectAccessibleAndFitting(page)

  await page.getByRole('navigation', { name: 'Principal' }).getByText('Financeiro').click()
  await page.getByRole('link', { name: 'Caixa' }).click()
  await page.getByRole('button', { name: 'Informar o saldo' }).click()
  await page.getByLabel('Quanto havia no caixa').fill('5.000')
  await page.getByLabel('No começo do dia').fill(day(-1))
  await page.getByRole('button', { name: 'Salvar saldo' }).click()

  await expect(page.locator('.cash-now dd')).toHaveText('R$\u00a03.700,00')
  await expect(page.getByRole('img', { name: /Saldo de/ })).toBeVisible()
  await expectAccessibleAndFitting(page)
})

test('a bill paid in part is split, and a wrong one is canceled with the reason', async ({
  page,
}) => {
  const send = await signUpConfirmed(page)
  await send('/finance/entries', {
    direction: 'payable',
    category: 'overhead',
    description: 'Aluguel do galpão',
    amount: '1000.00',
    due_on: day(3),
  })
  await page.goto('/financeiro')
  await expectAccessibleAndFitting(page)
  await page.getByRole('link', { name: 'Aluguel do galpão' }).click()
  await expectAccessibleAndFitting(page)

  await page.getByRole('button', { name: 'Dividir' }).click()
  await page.getByLabel('Valor da nova conta').fill('400')
  await expect(page.getByText(/Esta fica com R\$\s600,00/)).toBeVisible()
  await page.getByRole('button', { name: 'Dividir em duas' }).click()

  await expect(page.getByText(/2 contas em aberto, R\$\s1\.000,00 no total/)).toBeVisible()
  await page.getByRole('link', { name: 'Aluguel do galpão' }).first().click()
  await page.getByRole('button', { name: 'Cancelar conta' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Motivo').fill('Cobrado por engano')
  await dialog.getByRole('button', { name: 'Cancelar conta' }).click()
  await expect(page.getByText('Cobrado por engano')).toBeVisible()
})

test('the spreadsheet comes with the accents and the decimal comma', async ({ page }) => {
  const send = await signUpConfirmed(page)
  await send('/finance/entries', {
    direction: 'payable',
    category: 'material',
    description: 'Tijolo e argila',
    amount: '1234.5',
    due_on: '2027-01-10',
  })
  await page.goto('/financeiro')

  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Baixar planilha' }).click()
  const file = await waiting

  expect(file.suggestedFilename()).toBe('lancamentos.csv')
  const text = readFileSync(await file.path(), 'utf8')
  expect(text).toContain('Descrição')
  expect(text).toContain('A pagar;10/01/2027;Tijolo e argila')
  expect(text).toContain(';1234,50;')
})

test('the manager writes down project costs and never sees the cash', async ({ page, browser }) => {
  const send = await signUpConfirmed(page)
  const project = await referenceProject(send)
  await send('/finance/entries', {
    direction: 'payable',
    category: 'overhead',
    description: 'Aluguel do galpão',
    amount: '777.00',
    due_on: day(3),
  })
  const manager = await invited(browser, send, 'manager')
  await manager.goto('/financeiro')
  await expect(manager.getByText('Nenhuma conta em aberto')).toBeVisible()
  await expect(manager.getByRole('link', { name: 'Caixa' })).toHaveCount(0)

  await manager.getByRole('link', { name: 'Lançar conta a pagar' }).first().click()
  await manager.getByRole('button', { name: 'Reforma do apartamento 302' }).click()
  await manager.getByLabel('Descrição').fill('Areia')
  await manager.getByLabel('Valor total').fill('150')
  await expectAccessibleAndFitting(manager)
  await manager.getByRole('button', { name: 'Lançar conta a pagar' }).click()

  await expect(manager.getByRole('link', { name: 'Areia' })).toBeVisible()
  await expect(manager.getByText('Aluguel do galpão')).toHaveCount(0)
  await manager.goto('/financeiro/caixa')
  await expect(manager.getByText('Você não tem acesso a esta página')).toBeVisible()
  expect(project.id).toBeTruthy()
})

test('a cost far above the contract does not widen the panel of the phone', async ({ page }) => {
  const send = await signUpConfirmed(page)
  const project = await referenceProject(send)
  await send(`/projects/${project.id}/status`, { status: 'active' })
  await send('/finance/entries', {
    id: crypto.randomUUID(),
    direction: 'payable',
    project_id: project.id,
    category: 'material',
    description: 'Um zero a mais na digitação',
    amount: '1234567.89',
    due_on: day(-1),
  })
  await page.goto('/')
  await expect(page.getByText(/14\.955,71/)).toBeVisible()
  await expectAccessibleAndFitting(page)
})

test('a screen that no longer downloads says so in Portuguese and reloads', async ({ page }) => {
  await signUpConfirmed(page)
  // o que acontece numa aba aberta antes de uma publicação: o arquivo antigo da tela sumiu
  await page.route('**/assets/CashPage-*.js', (route) => route.abort())
  await page.goto('/financeiro/caixa')
  await expect(page.getByRole('heading', { name: 'Algo deu errado' })).toBeVisible()
  await expectAccessibleAndFitting(page)

  await page.unroute('**/assets/CashPage-*.js')
  await page.getByRole('button', { name: 'Recarregar a página' }).click()
  await expect(page.getByRole('heading', { name: 'Caixa', level: 1 })).toBeVisible()
})

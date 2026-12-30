// O cenário de referência no navegador (quickstart.md): do aceite do cliente à supressão, com os
// números conferidos à mão. A digitação do orçamento está em budgets.spec.ts.
import { expect, test, type Page } from '@playwright/test'
import { expectAccessibleAndFitting } from './fitting'
import { referenceBudget, signUpConfirmed } from './people'

const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toLocaleDateString('sv-SE', {
    timeZone: 'America/Sao_Paulo',
  })

const money = (text: string) => `R$\u00a0${text}`
const accounts = (page: Page) => page.getByRole('region', { name: 'Contas da obra' })
const section = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Seções da obra' }).getByText(name, { exact: true })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const inDialog = (page: Page, name: string) =>
  page.getByRole('dialog').getByRole('button', { name })

test('the reference project, from the acceptance to the suppression', async ({ page, browser }) => {
  test.slow()
  const send = await signUpConfirmed(page)
  const budget = await referenceBudget(send)
  await send(`/budgets/${budget.id}/send`, { lock_version: budget.lock_version })
  await page.goto(`/orcamentos/${budget.id}`)

  // 2. o cliente aceita pelo link, e o aceito vira obra
  const url = await page.getByRole('link', { name: 'Ver como o cliente vê' }).getAttribute('href')
  const client = await (await browser.newContext()).newPage()
  await client.goto(url!)
  await client.getByLabel('Nome completo').fill('Marina Costa')
  await client.getByRole('button', { name: 'Aceitar proposta' }).click()
  await expect(client.getByText(/^Aceita em/)).toBeVisible()
  await page.reload()
  await button(page, 'Iniciar obra').click()
  await inDialog(page, 'Iniciar obra').click()
  await expect(accounts(page)).toContainText('24,39%')
  await expect(accounts(page)).toContainText('do contrato ainda não viraram parcela')

  // 3. saldo do caixa e três parcelas
  await page.goto('/financeiro/caixa')
  await button(page, 'Informar o saldo').click()
  await page.getByLabel('Quanto havia no caixa').fill('5.000')
  await page.getByLabel('No começo do dia').fill(day(-1))
  await button(page, 'Salvar saldo').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.goto(`/orcamentos/${budget.id}`)
  await button(page, 'Gerar parcelas').click()
  await page.getByRole('dialog').getByRole('textbox', { name: 'Parcelas' }).fill('3')
  await page.getByLabel('Primeiro vencimento').fill(day(0))
  await inDialog(page, 'Gerar parcelas').click()

  // 4. recebe a primeira, paga o material, registra três diárias e mede 40% na alvenaria
  await page
    .getByRole('button', { name: /Dar baixa/ })
    .first()
    .click()
  await inDialog(page, 'Dar baixa').click()
  await expect(page.getByText(/^Recebido em/)).toBeVisible()
  await page.getByRole('link', { name: 'Lançar custo' }).click()
  await page.getByLabel('Descrição').fill('Material de alvenaria')
  await page.getByLabel('Valor total').fill('1.300')
  await page.getByLabel('Etapa').selectOption('Alvenaria')
  await button(page, 'Lançar conta a pagar').click()
  await button(page, 'Dar baixa em Material de alvenaria').click()
  await inDialog(page, 'Dar baixa').click()
  await expect(page.getByText(/^Pago em/)).toBeVisible()
  for (const name of ['João Pereira', 'Carlos Souza', 'Ana Ribeiro']) {
    await send('/workers', { name, trade: 'Pedreiro', daily_rate: '200.00' })
  }
  await section(page, 'Diárias').click()
  await page.getByRole('link', { name: 'Registrar diária' }).click()
  for (const name of ['João Pereira', 'Carlos Souza', 'Ana Ribeiro']) {
    await button(page, 'Adicionar profissional').click()
    await page
      .getByRole('dialog')
      .getByRole('button', { name: new RegExp(name) })
      .click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    const add = page
      .locator('details[open]')
      .getByRole('button', { name: `Somar meia diária a ${name}` })
    await add.click()
    await add.click()
  }
  const tape = page.locator('details[open]').getByRole('slider')
  await tape.focus()
  for (let step = 0; step < 4; step++) await page.keyboard.press('PageUp')
  await expect(page.getByText('3 diárias e Alvenaria em 40%')).toBeVisible()
  await button(page, 'Salvar o dia').click()
  await expect(page.getByText(/^Salvo às/)).toBeVisible()

  // 5. o resultado, na obra e no painel
  await page.getByRole('link', { name: 'Diárias da obra' }).click()
  await section(page, 'Visão geral').click()
  const row = page.getByRole('row').filter({ hasText: 'Alvenaria' })
  await expect(row).toContainText('Atenção: custo 19 pontos à frente do progresso')
  await expect(row).toContainText(money('1.900,00'))
  await expect(row).toContainText(`59% de ${money('3.200,00')}`)
  await expect(accounts(page)).toContainText(money('1.433,34'))
  await expect(accounts(page)).toContainText('24,39%')
  await expect(page.locator('.work .ruler-read-done b')).toHaveText('21%')
  await expect(page.locator('.work .ruler-read-cost b')).toHaveText('31%')
  await expectAccessibleAndFitting(page)
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.getByRole('link', { name: 'ObraFlux' }).click()
  await expect(page.getByRole('heading', { name: '1 obra pede atenção' })).toBeVisible()
  await expect(
    page.getByText('Na etapa Alvenaria, o custo está 19 pontos à frente do serviço.'),
  ).toBeVisible()
  await expect(page.getByRole('region', { name: /Caixa dos próximos/ })).toContainText(
    money('6.433,34'),
  )
  await expectAccessibleAndFitting(page)

  // 6. fechar as diárias não muda o comprometido; o saldo previsto passa a contar com elas
  await page.goto('/diarias')
  await button(page, 'Fechar 3 diárias').click()
  await expect(page.getByText(/3 contas a pagar criadas/)).toBeVisible()
  await page.goto('/financeiro/caixa?periodo=frente')
  await expect(page.locator('.cash-now dd')).toHaveText(money('6.433,34'))
  await expect(page.getByRole('row').last()).toContainText(money('11.300,00'))

  // 7. a supressão aceita encolhe o contrato, e a tela mostra o que ficou parcelado a mais
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/obras')
  await page.getByRole('link', { name: 'Reforma do apartamento 302' }).click()
  await expect(row).toContainText(money('1.900,00'))
  await section(page, 'Aditivos').click()
  await button(page, 'Criar supressão').click()
  await page.getByLabel('O que sai da obra').fill('Menos porcelanato')
  await button(page, 'Continuar').click()
  await button(page, 'Adicionar etapa').click()
  await page.getByLabel('Etapa da obra').selectOption('Revestimento')
  await button(page, 'Adicionar item').click()
  await page.getByLabel('Descrição').fill('Porcelanato')
  await page.getByLabel('Quantidade').fill('20')
  await page.getByLabel('Custo unitário').fill('40')
  await button(page, 'Fechar').click()
  await page.getByLabel('Margem desejada', { exact: true }).fill('25')
  await button(page, 'Dados da proposta').click()
  await page.getByLabel('Vale até').fill(day(10))
  await button(page, 'Usar estes dados').click()
  await button(page, 'Enviar proposta').click()
  await inDialog(page, 'Enviar proposta').click()
  await button(page, 'Registrar resposta').click()
  await inDialog(page, 'Registrar resposta').click()
  await expect(page.getByText('Registrada pela equipe')).toBeVisible()
  await page.getByRole('link', { name: 'Aditivos da obra' }).click()
  await section(page, 'Visão geral').click()
  await expect(accounts(page)).toContainText(money('7.133,36'))
  await expect(accounts(page)).toContainText(money('5.400,00'))
  await expect(accounts(page)).toContainText('24,30%')
  await expect(accounts(page)).toContainText(
    `Há ${money('1.066,64')} parcelados a mais que o contratado.`,
  )
  await expect(page.locator('.work .ruler-read-done b')).toHaveText('24%')
})

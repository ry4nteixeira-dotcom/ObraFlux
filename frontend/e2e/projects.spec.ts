// Fase 5, contra a API e o banco de verdade: do aceite à obra, e o contrato que muda (RF-11 a RF-14).
import { expect, test } from '@playwright/test'
import { expectAccessibleAndFitting } from './fitting'
import { invited, referenceBudget, referenceProject, signUpConfirmed } from './people'

test('an accepted budget becomes a project, and its progress is measured', async ({ page }) => {
  const send = await signUpConfirmed(page)
  const budget = await referenceBudget(send)
  await send(`/budgets/${budget.id}/send`, { lock_version: budget.lock_version })
  await send(`/budgets/${budget.id}/decision`, { decision: 'approved', name: 'Marina Costa' })
  await page.goto(`/orcamentos/${budget.id}`)

  await page.getByRole('button', { name: 'Iniciar obra' }).click()
  const dialog = page.getByRole('dialog', { name: 'Iniciar a obra' })
  await dialog.getByLabel('Entrega prevista').fill('2099-02-26')
  await dialog.getByRole('button', { name: 'Iniciar obra' }).click()

  await expect(page.getByRole('region', { name: 'Contas da obra' })).toContainText('24,39%')
  await page.getByRole('button', { name: 'Mudar situação' }).click()
  await page.getByRole('button', { name: 'Começar a obra' }).click()
  await expect(page.getByText('Ativa', { exact: true })).toBeVisible()
  await expectAccessibleAndFitting(page)

  await page.getByRole('link', { name: 'Etapas', exact: true }).click()
  const tape = page.getByRole('slider', { name: 'Progresso de Alvenaria' })
  await tape.focus()
  await page.keyboard.press('PageUp') // de 10 em 10, como todo controle deste tipo
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Salvo', { exact: true })).toBeVisible()
  await expectAccessibleAndFitting(page)

  // com o dedo: a boca da trena vai até onde ele solta, de 5 em 5
  await page.setViewportSize({ width: 1280, height: 900 })
  const scale = page.locator('.stage-tapes li').first().locator('.ruler-scale')
  const box = (await scale.boundingBox())!
  await page.mouse.move(box.x + box.width * 0.11, box.y + 10)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.41, box.y + 10, { steps: 6 })
  await page.mouse.up()
  await expect(tape).toHaveValue('40')
  await expect(page.getByText('Salvo', { exact: true })).toBeVisible()

  await page.reload()
  await expect(tape).toHaveValue('40')
  await page.getByRole('link', { name: 'Visão geral' }).click()
  await expect(page.getByText('do serviço feito')).toBeVisible()
  await expect(page.locator('.work .ruler-read-done b')).toHaveText('21%')
})

test('the client accepts a suppression and the contract shrinks', async ({ page, browser }) => {
  const send = await signUpConfirmed(page)
  const project = await referenceProject(send)
  await page.goto(`/obras/${project.id}/aditivos`)

  await page.getByRole('button', { name: 'Criar supressão' }).click()
  await page.getByLabel('O que sai da obra').fill('Menos porcelanato')
  await page.getByRole('button', { name: 'Continuar' }).click()

  await page.getByRole('button', { name: 'Adicionar etapa' }).click()
  await page.getByLabel('Etapa da obra').selectOption('Revestimento')
  await page.getByRole('button', { name: 'Adicionar item' }).click()
  await page.getByLabel('Descrição').fill('Porcelanato')
  await page.getByLabel('Quantidade').fill('20')
  await page.getByLabel('Custo unitário').fill('40')
  await page.getByRole('button', { name: 'Fechar' }).click()
  await page.getByLabel('Margem desejada', { exact: true }).fill('25')
  await expect(page.locator('.money-sum .is-total dd')).toHaveText('R$\u00a01.066,64')
  await page.getByRole('button', { name: 'Dados da proposta' }).click()
  await expect(page.getByLabel('Vale até')).toBeVisible()
  await expect(page.getByRole('searchbox', { name: 'Cliente', exact: true })).toHaveCount(0)
  await page.getByLabel('Vale até').fill('2099-01-20')
  await page.getByRole('button', { name: 'Usar estes dados' }).click()
  await expectAccessibleAndFitting(page)
  await page.getByRole('button', { name: 'Enviar proposta' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Enviar proposta' }).click()
  const link = page.getByRole('link', { name: 'Ver como o cliente vê' })
  const url = await link.getAttribute('href')

  const client = await (await browser.newContext()).newPage()
  await client.goto(url!)
  await expect(client.getByText('Valor a abater do contrato')).toBeVisible()
  await expectAccessibleAndFitting(client)
  await client.getByLabel('Nome completo').fill('Marina Costa')
  await client.getByRole('button', { name: 'Aceitar supressão' }).click()
  await expect(client.getByText(/^Aceita em/)).toBeVisible()

  await page.goto(`/obras/${project.id}`)
  const accounts = page.getByRole('region', { name: 'Contas da obra' })
  await expect(accounts).toContainText('R$\u00a07.133,36')
  await expect(accounts).toContainText('R$\u00a05.400,00')
  await page.getByRole('link', { name: 'Aditivos', exact: true }).click()
  await expect(page.getByText('−\u00a0R$\u00a01.066,64')).toBeVisible()
  await expectAccessibleAndFitting(page)
})

test('what the client asks is written down and turns into an addendum', async ({ page }) => {
  const send = await signUpConfirmed(page)
  const project = await referenceProject(send)
  await page.goto(`/obras/${project.id}/alteracoes`)

  await page.getByLabel('O que o cliente pediu').fill('Trocar o piso da varanda')
  await page.getByRole('button', { name: 'Anotar pedido' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Trocar o piso' })).toBeVisible()
  await expectAccessibleAndFitting(page)

  await page.getByRole('button', { name: 'Fazer aditivo' }).click()
  await page.getByRole('button', { name: 'Continuar' }).click()

  await expect(
    page.getByRole('heading', { name: 'Trocar o piso da varanda', level: 1 }),
  ).toBeVisible()
  await expect(page.getByText(/O contrato só muda quando Marina Costa aceitar/)).toBeVisible()
})

test('the field sees only its project, and no amount anywhere', async ({ page, browser }) => {
  const send = await signUpConfirmed(page)
  const project = await referenceProject(send)
  await referenceProject(send, 'Outra obra')
  const field = await invited(browser, send, 'field')
  await field.goto('/obras')
  await expect(field.getByText('Nenhuma obra para você ainda')).toBeVisible()

  await page.goto(`/obras/${project.id}/acesso`)
  await page.getByRole('checkbox', { name: 'Carlos Souza' }).check()
  await expect(page.getByText('Salvo', { exact: true })).toBeAttached()
  await expectAccessibleAndFitting(page)

  await field.reload()
  await expect(field.getByRole('listitem').filter({ hasText: 'Reforma' })).toHaveCount(1)
  await expect(field.getByText('Outra obra')).toHaveCount(0)
  await field.getByRole('link', { name: 'Reforma do apartamento 302' }).click()
  await expect(field.getByRole('heading', { name: 'Quanto avançou' })).toBeVisible()
  await expectAccessibleAndFitting(field)
  expect(await field.locator('body').innerText()).not.toContain('R$')

  await page.getByRole('checkbox', { name: 'Carlos Souza' }).uncheck()
  await expect(page.getByText('Salvando…', { exact: true })).toHaveCount(0)
  await expect(page.getByText('Salvo', { exact: true })).toBeAttached()
  await field.reload()
  await expect(field.getByText('Não encontramos o que você pediu.')).toBeVisible()
})

test('a project already running is registered with its own stages', async ({ page }) => {
  await signUpConfirmed(page)
  await page.goto('/obras')
  await expect(page.getByText('Nenhuma obra ainda')).toBeVisible()
  await expectAccessibleAndFitting(page)
  await page.getByRole('link', { name: 'Cadastrar obra' }).first().click()
  await page.getByRole('searchbox', { name: 'Cliente', exact: true }).fill('Café Mirante')
  await page.getByRole('button', { name: 'Cadastrar “Café Mirante”' }).click()
  await page.getByLabel('Nome da obra').fill('Fachada do Café Mirante')
  await page.getByLabel('Valor contratado').fill('50.000')
  await expectAccessibleAndFitting(page)
  await page.getByRole('button', { name: 'Cadastrar obra' }).click()

  await page.getByRole('button', { name: 'Criar etapas' }).click()
  await page.getByLabel('Nome da etapa').fill('Pintura')
  await page.getByLabel('Custo previsto').fill('20.000')
  await expectAccessibleAndFitting(page)
  await page.getByRole('button', { name: 'Salvar etapas' }).click()

  await page.getByRole('link', { name: 'Visão geral' }).click()
  const accounts = page.getByRole('region', { name: 'Contas da obra' })
  await expect(accounts).toContainText('60,00%')
})

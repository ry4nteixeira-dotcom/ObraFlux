// Fase 4, contra a API e o banco de verdade: o cliente responde pelo link (RF-09, RF-10, RF-37).
import { expect, test, type Browser, type Page } from '@playwright/test'
import { expectAccessibleAndFitting } from './fitting'
import { ownAddress, referenceBudget, signUpConfirmed, type Send } from './people'

const PHONE = { width: 360, height: 740 }

/** Envia o orçamento de referência e devolve o endereço que o cliente recebe. */
async function sentProposal(page: Page, send: Send) {
  await send('/organization', { phone: '(11) 0000-0000', email: 'contato@exemplo.com' }, 'patch')
  const budget = await referenceBudget(send)
  await send(`/budgets/${budget.id}/send`, { lock_version: budget.lock_version })
  const answer = await page.request.get(`/api/v1/budgets/${budget.id}/share-link`)
  return { id: budget.id, url: ((await answer.json()) as { url: string }).url }
}

/** O cliente: outro navegador, sem sessão nenhuma. */
async function client(browser: Browser, url: string) {
  const page = await (await browser.newContext({ viewport: PHONE })).newPage()
  await ownAddress(page)
  await page.goto(url)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Reforma do apartamento 302')
  return page
}

test('the client accepts on the phone and the team sees it', async ({ page, browser }) => {
  const send = await signUpConfirmed(page)
  const { id, url } = await sentProposal(page, send)
  const phone = await client(browser, url)

  // RN-08: nem no texto, nem escondido no documento
  expect(await phone.content()).not.toMatch(/custo|markup|margem|lucro|6\.200,00/i)
  await expect(phone.locator('.big-amount')).toHaveText('R$\u00a08.200,00')
  await expectAccessibleAndFitting(phone)
  await phone.setViewportSize(PHONE)
  await phone.getByLabel('Nome completo').fill('Marina Costa')
  await phone.getByRole('button', { name: 'Aceitar proposta' }).click()

  await expect(phone.getByText(/^Aceita em/)).toBeVisible()
  await expect(phone.getByRole('button', { name: 'Aceitar proposta' })).toBeHidden()
  await expectAccessibleAndFitting(phone)
  await phone.reload()
  await expect(phone.getByText(/^Aceita em/)).toBeVisible()

  await page.goto(`/orcamentos/${id}`)
  await expect(page.getByText('Aceita por')).toBeVisible()
  await expect(page.getByText('Pelo link')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Criar revisão' })).toHaveCount(0)
  await expectAccessibleAndFitting(page)
})

test('the client refuses, and the reason is only for the team', async ({ page, browser }) => {
  const send = await signUpConfirmed(page)
  const { id, url } = await sentProposal(page, send)
  const phone = await client(browser, url)

  await phone.getByRole('button', { name: 'Recusar proposta' }).click()
  const dialog = phone.getByRole('dialog', { name: 'Recusar a proposta?' })
  await dialog.getByLabel('Nome completo').fill('Marina Costa')
  await dialog.getByLabel(/^Motivo/).fill('Ficou acima do que eu esperava')
  await expectAccessibleAndFitting(phone)
  await dialog.getByRole('button', { name: 'Recusar proposta' }).click()

  await expect(phone.getByText(/^Recusada em/)).toBeVisible()
  expect(await phone.content()).not.toContain('Ficou acima')
  await page.goto(`/orcamentos/${id}`)
  await expect(page.getByText('Ficou acima do que eu esperava')).toBeVisible()
})

test('the team mails the link, registers an answer and revises', async ({ page, browser }) => {
  const send = await signUpConfirmed(page)
  const { id, url } = await sentProposal(page, send)
  await page.goto(`/orcamentos/${id}`)

  await page.getByRole('button', { name: 'Mandar por e-mail' }).click()
  await expect(page.getByText(/^Proposta enviada para marina/)).toBeVisible()
  await expectAccessibleAndFitting(page)

  await page.getByRole('button', { name: 'Registrar resposta' }).click()
  await expectAccessibleAndFitting(page)
  await page.getByText('Recusou').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Registrar resposta' }).click()
  await expect(page.getByText('Registrada pela equipe')).toBeVisible()

  await page.getByRole('button', { name: 'Criar revisão' }).click()
  await expect(page.getByText('1, revisão 2')).toBeVisible()
  const phone = await client(browser, url)
  await expect(phone.getByText('Existe uma versão mais nova desta proposta')).toBeVisible()
  await expectAccessibleAndFitting(phone)
})

test('two people open the link and only the first answer counts', async ({ page, browser }) => {
  const send = await signUpConfirmed(page)
  const { url } = await sentProposal(page, send)
  const [first, second] = [await client(browser, url), await client(browser, url)]
  await first.getByLabel('Nome completo').fill('Marina Costa')
  await first.getByRole('button', { name: 'Aceitar proposta' }).click()
  await expect(first.getByText(/^Aceita em/)).toBeVisible()

  await second.getByLabel('Nome completo').fill('Outra Pessoa')
  await second.getByRole('button', { name: 'Aceitar proposta' }).click()

  await expect(second.getByText(/^Aceita em/)).toBeVisible()
  await expect(second.locator('.signed-name')).toHaveText('Marina Costa')
})

test('on paper there are no buttons and every stage is open', async ({ page, browser }) => {
  const send = await signUpConfirmed(page)
  const { url } = await sentProposal(page, send)
  const paper = await client(browser, url)

  await paper.evaluate(() => window.dispatchEvent(new Event('beforeprint')))
  await paper.emulateMedia({ media: 'print' })

  await expect(paper.getByRole('button', { name: 'Aceitar proposta' })).toBeHidden()
  await expect(paper.getByRole('button', { name: /Imprimir/ })).toBeHidden()
  await expect(paper.getByRole('rowheader', { name: 'Azulejista' })).toBeVisible()
  await expect(paper.getByText('Nome e assinatura')).toBeVisible()
})

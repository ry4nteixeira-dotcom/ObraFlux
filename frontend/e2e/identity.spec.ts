// Fase 2, contra a API e o banco de verdade: criar conta, sair, entrar e mexer na empresa.
import { expect, test, type Page } from '@playwright/test'
import { expectAccessibleAndFitting } from './fitting'
import { longEmail, ownAddress, PASSWORD } from './people'

test.beforeEach(({ page }) => ownAddress(page))

async function signUp(page: Page, company: string) {
  const email = longEmail('pessoa')
  await page.goto('/cadastrar')
  await page.getByLabel('Seu nome').fill('Ana Souza')
  await page.getByLabel('Nome da empresa').fill(company)
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Criar conta' }).click()
  await expect(page.getByRole('heading', { name: 'Painel' })).toBeVisible()
  return email
}

const openAccount = (page: Page) =>
  page
    .getByRole('button', { name: /^(Ana Souza|Mais)/ })
    .filter({ visible: true })
    .click()

test('a person creates the company, leaves and comes back', async ({ page }) => {
  const email = await signUp(page, 'Reformas Souza')
  await expect(page.getByText('Nenhuma obra ainda')).toBeVisible() // o painel de quem acabou de chegar
  await expectAccessibleAndFitting(page)

  await openAccount(page)
  await page.getByRole('button', { name: 'Sair' }).click()
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible()

  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill(PASSWORD)
  await page.getByLabel('Senha').press('Enter')
  await expect(page.getByRole('heading', { name: 'Painel' })).toBeVisible()
})

test('the company data is saved and the long name does not break the screen', async ({ page }) => {
  await signUp(page, 'Construtora e Reformas dos Irmãos Albuquerque Cavalcanti de Vasconcelos')
  await openAccount(page)
  await page.getByRole('link', { name: 'Dados da empresa' }).click()

  await page.getByLabel('CNPJ ou CPF').fill('12345678000190')
  await page.getByRole('button', { name: 'Salvar dados' }).click()

  await expect(page.getByText('Dados salvos.')).toBeVisible()
  await expectAccessibleAndFitting(page)
  await page.reload()
  await expect(page.getByLabel('CNPJ ou CPF')).toHaveValue('12345678000190')
})

test('without a confirmed e-mail nobody is invited', async ({ page }) => {
  await signUp(page, 'Reformas Souza')

  await openAccount(page)
  await page.getByRole('link', { name: 'Pessoas e convites' }).click()

  await expect(page.getByRole('button', { name: 'Enviar convite' })).toBeDisabled()
  await expect(page.getByText('Só você por aqui.', { exact: false })).toBeVisible()
  await expectAccessibleAndFitting(page)
})

test('server errors land next to the field', async ({ page }) => {
  await page.goto('/cadastrar')
  await page.getByLabel('Seu nome').fill('Ana Souza')
  await page.getByLabel('Nome da empresa').fill('Reformas Souza')
  await page.getByLabel('E-mail').fill(longEmail('pessoa'))
  await page.getByLabel('Senha').fill('123456789012')

  await page.getByRole('button', { name: 'Criar conta' }).click()

  await expect(page.getByText('Esta senha é muito usada. Escolha outra.')).toBeVisible()
  await expect(page.getByLabel('Senha')).toBeFocused()
  await expectAccessibleAndFitting(page)
})

test('the screens of the e-mail links are accessible', async ({ page }) => {
  for (const path of [
    '/recuperar-senha',
    '/redefinir-senha#token-que-nao-vale-mais-000000',
    '/confirmar-email#token-que-nao-vale-mais-000000',
    '/convite#token-que-nao-vale-mais-000000',
    '/nao-existe',
  ]) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expectAccessibleAndFitting(page)
  }
})

// A segunda etapa na entrada, contra a API e o banco de verdade (SEC-28).
import { createHmac } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { expectAccessibleAndFitting } from './fitting'
import { longEmail, ownAddress, PASSWORD } from './people'

test.beforeEach(({ page }) => ownAddress(page))

/** O que o aplicativo autenticador mostraria (RFC 6238). */
function appCode(key: string, stepsAhead = 0): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  const bits = [...key.replaceAll(' ', '')]
    .map((letter) => alphabet.indexOf(letter).toString(2).padStart(5, '0'))
    .join('')
  const secret = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)))
  const step = Buffer.alloc(8)
  step.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + stepsAhead))
  const digest = createHmac('sha1', secret).update(step).digest()
  const number = digest.readUInt32BE(digest.at(-1)! & 0x0f) & 0x7fffffff
  return String(number % 1_000_000).padStart(6, '0')
}

test('a person turns the second step on and enters with it', async ({ page }) => {
  const email = longEmail('pessoa')
  await page.goto('/cadastrar')
  await page.getByLabel('Seu nome').fill('Ana Souza')
  await page.getByLabel('Nome da empresa').fill('Reformas Souza')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Criar conta' }).click()
  await expect(page.getByRole('heading', { name: 'Painel' })).toBeVisible()

  await page.goto('/conta')
  await page.getByLabel('Sua senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Começar' }).click()
  const key = await page.locator('.secret-key').innerText()
  await expectAccessibleAndFitting(page)
  // o código do passo anterior vale, e deixa o atual livre para a entrada
  await page.getByLabel('Código de 6 dígitos').fill(appCode(key, -1))
  await page.getByRole('button', { name: 'Ligar' }).click()
  await expect(page.locator('li')).toHaveCount(8)
  await expectAccessibleAndFitting(page)
  await page.getByRole('button', { name: 'Já guardei os códigos' }).click()
  await expect(page.getByText('Restam 8 códigos de recuperação')).toBeVisible()
  await expectAccessibleAndFitting(page)

  await page.context().clearCookies()
  await page.goto('/entrar')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await page.getByLabel('Código de 6 dígitos').fill(appCode(key))
  await expectAccessibleAndFitting(page)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: 'Painel' })).toBeVisible()
})

// Fase 3, contra a API e o banco de verdade: do cliente ao orçamento enviado (RF-05 a RF-08, RF-23).
import { expect, test, type Page } from '@playwright/test'
import { expectAccessibleAndFitting } from './fitting'
import { referenceBudget, signUpConfirmed } from './people'

const total = (page: Page) => page.locator('.money-sum .is-total dd')
const margin = (page: Page) => page.locator('.money-sum .is-margin dd')
const drawer = (page: Page) => page.locator('dialog.drawer')

async function typeItem(
  page: Page,
  [description, kind, quantity, unit, cost]: [string, 'Material' | 'Mão de obra', ...string[]],
) {
  await expect(page.getByLabel('Descrição')).toBeFocused()
  await page.keyboard.type(description)
  await page.keyboard.press('Enter') // da descrição para o tipo
  if (kind === 'Mão de obra') await page.keyboard.press('ArrowDown')
  await expect(page.getByLabel('Tipo').locator('option:checked')).toHaveText(kind)
  for (const text of [quantity, unit, cost]) {
    await page.keyboard.press('Tab')
    await page.keyboard.type(text!)
  }
}

test('the reference budget is typed from nothing, saved and sent', async ({ page }) => {
  await signUpConfirmed(page)
  await page.goto('/orcamentos')
  await expect(page.getByText('Nenhum orçamento ainda')).toBeVisible()
  await expectAccessibleAndFitting(page)
  await page.getByRole('link', { name: 'Criar orçamento' }).first().click()

  await page.getByRole('searchbox', { name: 'Cliente', exact: true }).fill('Marina Costa')
  await page.getByRole('button', { name: 'Cadastrar “Marina Costa”' }).click()
  await page.getByLabel('Obra').fill('Reforma do apartamento 302')
  await expectAccessibleAndFitting(page)
  await page.getByRole('button', { name: 'Criar orçamento' }).click()

  await page.getByRole('button', { name: 'Adicionar etapa' }).click()
  await page.keyboard.type('Alvenaria')
  await page.keyboard.press('Enter')
  await typeItem(page, ['Blocos de concreto', 'Material', '100', 'un', '12'])
  await page.keyboard.press('Enter')
  await typeItem(page, ['Pedreiro', 'Mão de obra', '10', 'diárias', '200'])
  await page.getByRole('button', { name: 'Fechar' }).click()
  await page.getByRole('button', { name: 'Adicionar etapa' }).click()
  await page.keyboard.type('Revestimento')
  await page.keyboard.press('Enter')
  await typeItem(page, ['Porcelanato', 'Material', '50', 'm²', '40,00'])
  await page.keyboard.press('Enter')
  await typeItem(page, ['Azulejista', 'Mão de obra', '4', 'diárias', '250,00'])
  await page.getByRole('button', { name: 'Fechar' }).click()
  await page.getByLabel('Margem desejada', { exact: true }).fill('25')
  await expect(page.getByLabel('Markup')).toHaveValue('33,33')
  await page.getByLabel('Desconto').fill('66,46')
  await expect(total(page)).toHaveText('R$\u00a08.200,00')
  await expect(margin(page)).toHaveText('24,39%')

  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByText(/^Salvo às/)).toBeVisible()
  await page.reload()

  // o que volta é o que o servidor calculou
  await expect(total(page)).toHaveText('R$\u00a08.200,00')
  await expect(page.getByRole('button', { name: /Pedreiro/ })).toContainText('2.666,60')
  await expectAccessibleAndFitting(page)

  await page.getByRole('button', { name: 'Enviar proposta' }).click()
  const dialog = page.getByRole('dialog', { name: 'Enviar a proposta para Marina Costa?' })
  await dialog.getByRole('button', { name: 'Enviar proposta' }).click()

  await expect(page.getByText(/esperando a resposta de Marina Costa/)).toBeVisible()
  await expect(page.getByLabel('Desconto')).toBeDisabled()
  await expectAccessibleAndFitting(page)

  await page.getByRole('button', { name: 'Criar revisão' }).click()
  await expect(page.getByText('1, revisão 2')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Revisão 1' })).toBeVisible()
})

test('forty items are typed without leaving the keyboard', async ({ page }) => {
  const send = await signUpConfirmed(page)
  const client = await send<{ id: string }>('/clients', { name: 'Marina Costa' })
  const budget = await send<{ id: string }>('/budgets', { client_id: client.id, title: 'Casa' })
  await page.goto(`/orcamentos/${budget.id}`)
  await page.getByRole('button', { name: 'Adicionar etapa' }).focus()

  await page.keyboard.press('Enter')
  await page.keyboard.type('Obra toda')
  await page.keyboard.press('Enter')
  for (let index = 1; index <= 40; index++) {
    await typeItem(page, [`Serviço ${index}`, 'Material', '2', 'un', '35'])
    if (index < 40) await page.keyboard.press('Enter')
  }
  await page.keyboard.press('Escape')

  await expect(drawer(page)).toBeHidden()
  await expect(page.getByText('40 itens')).toBeVisible()
  await expect(total(page)).toHaveText('R$\u00a02.800,00')
  await expect(page.getByRole('button', { name: /Serviço 40/ })).toBeFocused()
})

test('pulling the edge between cost and profit changes the price', async ({ page }) => {
  const send = await signUpConfirmed(page)
  const budget = await referenceBudget(send)
  await page.goto(`/orcamentos/${budget.id}`)
  const box = (await page.locator('.split').boundingBox())!

  await page.mouse.move(box.x + box.width * 0.75, box.y + 20)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.5, box.y + 20, { steps: 8 })
  await page.mouse.up()

  await expect(margin(page)).toHaveText(/^(49|50),\d\d%$/)
  await expect(page.getByLabel('Margem desejada', { exact: true })).toHaveValue(/^50,\d0$/)
  await page.getByRole('slider').focus()
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByLabel('Margem desejada', { exact: true })).toHaveValue(/^50,\d0$/)
})

test('two people editing: the second is warned and nothing is overwritten', async ({ page }) => {
  const send = await signUpConfirmed(page)
  const budget = await referenceBudget(send)
  await page.goto(`/orcamentos/${budget.id}`)
  await page.getByLabel('Desconto').fill('10')
  // o mesmo orçamento é salvo em outra aba
  const other = await page.context().newPage()
  await other.goto(`/orcamentos/${budget.id}`)
  await other.getByLabel('Desconto').fill('100')
  await other.getByRole('button', { name: 'Salvar' }).click()
  await expect(other.getByText(/^Salvo às/)).toBeVisible()

  await page.getByRole('button', { name: 'Salvar' }).click()

  const dialog = page.getByRole('dialog', { name: 'Paulo Lima salvou antes de você' })
  await expect(dialog).toContainText('R$\u00a08.166,46')
  await expectAccessibleAndFitting(page)
  await dialog.getByRole('button', { name: 'Carregar a versão nova' }).click()
  await expect(page.getByLabel('Desconto')).toHaveValue('100,00')
})

test('extreme content fits everywhere', async ({ page }) => {
  const send = await signUpConfirmed(page, 'Construtora dos Irmãos Albuquerque Cavalcanti')
  const name = 'Condomínio Residencial Parque das Acácias do Alto da Boa Vista, torre B '.repeat(2)
  const client = await send<{ id: string }>('/clients', { name, notes: 'x'.repeat(2000) })
  const body = { client_id: client.id, title: name }
  const budget = await send<{ id: string }>('/budgets', body)
  await send(
    `/budgets/${budget.id}`,
    {
      ...body,
      lock_version: 1,
      markup_percent: '0.00',
      discount_amount: '0.00',
      valid_until: null,
      terms: 'y'.repeat(5000),
      stages: [
        {
          id: crypto.randomUUID(),
          name: 'Instalações'.repeat(14),
          items: [
            {
              id: crypto.randomUUID(),
              category: 'other',
              description: 'Fornecimento'.repeat(25),
              unit: 'conjuntos',
              quantity: '1',
              unit_cost: '999999999.99',
            },
          ],
        },
      ],
    },
    'put',
  )

  for (const path of ['/orcamentos', `/orcamentos/${budget.id}`, `/clientes/${client.id}`]) {
    await page.goto(path)
    await expect(page.getByText('Carregando')).toHaveCount(0)
    await expectAccessibleAndFitting(page)
  }
  await page.goto(`/orcamentos/${budget.id}`)
  await page.getByRole('button', { name: /Fornecimento/ }).click()
  await expectAccessibleAndFitting(page)
})

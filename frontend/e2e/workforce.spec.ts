// Fase 7, contra a API e o banco de verdade: o dia do campo e o fechamento (RF-17 a RF-19, RF-29).
import { expect, test, type Page } from '@playwright/test'
import { expectAccessibleAndFitting } from './fitting'
import { invited, referenceProject, signUpConfirmed, type Send } from './people'

const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toLocaleDateString('sv-SE', {
    timeZone: 'America/Sao_Paulo',
  })

type Item = { id: string }

async function crewOf(send: Send, project: Item, people: [string, string][]) {
  const workers = []
  for (const [name, daily_rate] of people) {
    workers.push(await send<Item>('/workers', { name, trade: 'Pedreiro', daily_rate }))
  }
  await send(
    `/projects/${project.id}/workers`,
    { workers: workers.map(({ id }) => ({ worker_id: id })) },
    'put',
  )
  return workers
}

const openFold = (page: Page) => page.locator('details[open]')
const add = (page: Page, name: string) =>
  openFold(page).getByRole('button', { name: `Somar meia diária a ${name}` })

test('the field records the day by hand, loses the connection and saves again', async ({
  page,
  browser,
}) => {
  const send = await signUpConfirmed(page)
  const project = await referenceProject(send)
  await crewOf(send, project, [
    ['João Pereira', '200.00'],
    ['Carlos Souza', '150.00'],
  ])
  const field = await invited(browser, send, 'field')
  await field.goto('/')
  await expect(field.getByText('Nenhuma obra para você ainda')).toBeVisible()
  const members = await page.request.get(`/api/v1/projects/${project.id}/members`)
  const { items } = (await members.json()) as { items: { membership_id: string }[] }
  await send(
    `/projects/${project.id}/members`,
    { membership_ids: items.map((item) => item.membership_id) },
    'put',
  )

  await field.reload()
  await expect(field.getByText('Nada marcado ainda')).toBeVisible()
  await add(field, 'João Pereira').click()
  await add(field, 'João Pereira').click()
  await add(field, 'Carlos Souza').click()
  const tape = openFold(field).getByRole('slider', { name: 'Progresso de Alvenaria' })
  await tape.focus()
  for (let step = 0; step < 4; step++) await field.keyboard.press('PageUp')
  await expect(field.getByText('1,5 diárias e Alvenaria em 40%')).toBeVisible()
  await expectAccessibleAndFitting(field)

  await field.context().setOffline(true)
  await field.getByRole('button', { name: 'Salvar o dia' }).click()
  await expect(field.getByText(/^Sem conexão:/)).toBeVisible()
  await expect(field.getByText('1,5 diárias e Alvenaria em 40%')).toBeVisible()
  await field.context().setOffline(false)
  await field.getByRole('button', { name: 'Salvar o dia' }).click()
  await expect(field.getByText(/^Salvo às/)).toBeVisible()

  // está tudo lá, e uma vez só
  await field.reload()
  await expect(field.getByText('1,5 diárias já salvas')).toBeVisible()
  await expect(tape).toHaveValue('40')
  const logs = await page.request.get(`/api/v1/work-logs?project_id=${project.id}`)
  expect(((await logs.json()) as { total: number }).total).toBe(2)
  expect(await field.locator('body').innerText()).not.toContain('R$')
})

test('from the day to the bill: logs are closed and the project can end', async ({ page }) => {
  const send = await signUpConfirmed(page)
  const project = await referenceProject(send)
  await send(`/projects/${project.id}/status`, { status: 'active' })
  const [joao, ana] = await crewOf(send, project, [
    ['João Pereira', '200.00'],
    ['Ana Ribeiro', '250.00'],
  ])
  for (const offset of [-2, -1]) {
    await send('/work-logs/batch', {
      project_id: project.id,
      work_date: day(offset),
      logs: [
        { worker_id: joao!.id, stage_id: project.stages[0]!.id, day_fraction: '1' },
        { worker_id: ana!.id, stage_id: project.stages[1]!.id, day_fraction: '0.5' },
      ],
    })
  }
  await page.goto(`/obras/${project.id}`)
  await page.getByRole('button', { name: 'Mudar situação' }).click()
  await page.getByRole('radio', { name: /Concluir a obra/ }).check()
  await page.getByRole('button', { name: 'Concluir a obra' }).click()
  await page.getByRole('link', { name: 'Fechar as diárias' }).click()

  const row = page.getByRole('row').filter({ hasText: 'João Pereira' })
  await expect(row).toContainText('R$\u00a0400,00')
  await expectAccessibleAndFitting(page)
  await page.getByLabel('Vencimento').fill(day(5))
  await page.getByRole('button', { name: 'Fechar 3 diárias' }).click()
  await expect(page.getByText(/2 contas a pagar criadas, R\$\s650,00 no total/)).toBeVisible()
  await expect(page.getByText('Nenhuma diária em aberto')).toBeVisible()

  await page.getByRole('link', { name: 'Ver contas a pagar' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'João Pereira' })).toContainText(
    '2 diárias, de',
  )
  await page.goto(`/obras/${project.id}/diarias`)
  await expect(page.getByText('Fechada')).toHaveCount(4)
  await expectAccessibleAndFitting(page)
  await page.getByRole('button', { name: 'Mudar situação' }).click()
  await page.getByRole('radio', { name: /Concluir a obra/ }).check()
  await expect(page.getByText(/Esta obra tem 2 contas em aberto/)).toBeVisible()
  await page.getByRole('button', { name: 'Concluir a obra' }).click()
  await expect(page.getByText('Concluída', { exact: true })).toBeVisible()
})

test('workers and the crew of a project are kept by the office', async ({ page }) => {
  const send = await signUpConfirmed(page)
  const project = await referenceProject(send)
  await page.goto('/profissionais')
  await expect(page.getByText('Nenhum profissional ainda')).toBeVisible()
  await expectAccessibleAndFitting(page)
  await page.getByRole('link', { name: 'Cadastrar profissional' }).first().click()
  await page.getByLabel('Nome', { exact: true }).fill('João Pereira')
  await page.getByLabel('Ofício').fill('Pedreiro')
  await page.getByLabel('Valor do dia').fill('200')
  await expectAccessibleAndFitting(page)
  await page.getByRole('button', { name: 'Cadastrar profissional' }).click()
  await expect(page.getByText('R$\u00a0200,00 por dia')).toBeVisible()

  await page.goto(`/obras/${project.id}/equipe`)
  await page.getByRole('button', { name: 'João Pereira' }).click()
  await page.getByLabel('Função nesta obra').fill('Assentamento')
  await expectAccessibleAndFitting(page)
  await page.getByRole('button', { name: 'Salvar equipe' }).click()
  await expect(page.getByText('Equipe salva.')).toBeVisible()

  await page.goto(`/hoje?obra=${project.id}`)
  await expect(openFold(page).getByText('Assentamento')).toBeVisible()
  await expectAccessibleAndFitting(page)
})

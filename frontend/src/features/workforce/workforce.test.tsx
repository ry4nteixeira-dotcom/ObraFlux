// @vitest-environment jsdom
// Profissionais, equipe, diárias da obra e fechamento (RF-17 a RF-19, RF-29).
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import { App } from '../../app/App'
import { entriesOf } from '../../test/finance'
import { answer, listOf, me, problem, requests, serve } from '../../test/fake-server'
import { referenceProject } from '../../test/projects'
import { click, open, prepareScreen, type } from '../../test/screen'
import { workLog, worker } from '../../test/workforce'

prepareScreen()

type Routes = Parameters<typeof serve>[0]

function start(path: string, routes: Routes = {}, role: Parameters<typeof me>[0] = 'manager') {
  serve({
    'GET /api/v1/me': answer(200, me(role)),
    'GET /api/v1/projects/o1': answer(200, referenceProject()),
    'GET /api/v1/finance/entries': entriesOf([]),
    ...routes,
  })
  open(path)
  render(<App />)
}

const plain = (node: Element) => node.textContent!.replaceAll('\u00a0', ' ')

test('workers are listed with what they do and what a day costs', async () => {
  start('/profissionais', { 'GET /api/v1/workers': listOf([worker()]) })

  const row = (await screen.findByRole('link', { name: 'João Pereira' })).closest('li')!
  expect(plain(row)).toContain('Pedreiro')
  expect(plain(row)).toContain('R$ 200,00 por dia')
})

test('a worker is written down, and changing the rate says what it does not change', async () => {
  start('/profissionais/novo', {
    'POST /api/v1/workers': answer(201, worker()),
    'GET /api/v1/workers': listOf([worker()]),
  })
  await screen.findByLabelText('Nome')
  type('Nome', 'João Pereira')
  type('Ofício (opcional)', 'Pedreiro')
  type('Valor do dia', '200')
  click('Cadastrar profissional')

  await waitFor(async () =>
    expect(await requests('POST /api/v1/workers')).toMatchObject([
      { name: 'João Pereira', trade: 'Pedreiro', phone: null, daily_rate: '200.00' },
    ]),
  )
})

test('archiving a worker keeps the history', async () => {
  start('/profissionais/w1', {
    'GET /api/v1/workers/w1': answer(200, worker()),
    'POST /api/v1/workers/w1/archive': answer(200, worker({ archived: true })),
  })
  expect(await screen.findByText(/vale para as próximas diárias/)).toBeTruthy()

  click('Arquivar')

  expect(await screen.findByRole('button', { name: 'Desarquivar' })).toBeTruthy()
})

test('the crew of a project has a role and a period', async () => {
  const member = {
    worker_id: 'w1',
    name: 'João Pereira',
    trade: 'Pedreiro',
    role_note: null,
    starts_on: null,
    ends_on: null,
  }
  start('/obras/o1/equipe', {
    'GET /api/v1/projects/o1/workers': answer(200, { items: [member] }),
    'GET /api/v1/workers': listOf([worker(), worker({ id: 'w2', name: 'Ana Ribeiro' })]),
    'PUT /api/v1/projects/o1/workers': answer(200, { items: [member] }),
  })
  type(await screen.findByLabelText('Função nesta obra').then(() => 'Função nesta obra'), 'Reboco')
  fireEvent.click(await screen.findByRole('button', { name: 'Ana Ribeiro' }))
  // quem já está na equipe não aparece para escolher de novo
  expect(screen.queryByRole('button', { name: 'João Pereira' })).toBeNull()

  click('Salvar equipe')

  await waitFor(async () =>
    expect(await requests('PUT /api/v1/projects/o1/workers')).toEqual([
      {
        workers: [
          { worker_id: 'w1', role_note: 'Reboco', starts_on: null, ends_on: null },
          { worker_id: 'w2', role_note: null, starts_on: null, ends_on: null },
        ],
      },
    ]),
  )
  expect(await screen.findByText('Equipe salva.')).toBeTruthy()
})

test('the work logs of a project say what is still to be closed', async () => {
  const list = { page: 1, page_size: 50, days_total: '2', amount_total: '400.00' }
  start('/obras/o1/diarias', {
    'GET /api/v1/work-logs': answer(200, {
      ...list,
      total: 2,
      items: [workLog(), workLog({ id: 'd2', closed: true, entry_id: 'l1', stage: null })],
    }),
  })

  const rows = (await screen.findAllByRole('listitem')).map(plain).filter((t) => /João/.test(t))
  expect(rows[0]).toContain('29/12/2026')
  expect(rows[0]).toContain('1 diária')
  expect(rows[0]).toContain('Em aberto')
  expect(rows[1]).toContain('Fechada')
  expect(screen.getByRole('link', { name: 'Registrar diária' }).getAttribute('href')).toBe(
    '/hoje?obra=o1',
  )
  expect(screen.getByRole('link', { name: 'Fechar diárias' }).getAttribute('href')).toBe(
    '/diarias?obra=o1',
  )
})

const preview = {
  groups: [
    {
      worker: { id: 'w1', name: 'João Pereira' },
      project: { id: 'o1', name: 'Reforma do apartamento 302' },
      stage: { id: 'e1', name: 'Alvenaria' },
      days: '2.5',
      amount: '500.00',
      work_log_ids: ['d1', 'd2', 'd3'],
    },
  ],
  total: '500.00',
  fingerprint: 'a'.repeat(64),
  more: false,
}

test('closing shows what each one gets, and closes exactly that', async () => {
  start('/diarias', {
    'POST /api/v1/work-logs/closing/preview': answer(200, preview),
    'POST /api/v1/work-logs/closing': answer(201, { entries: 1, total: '500.00' }),
  })

  const row = (await screen.findByRole('rowheader', { name: /João Pereira/ })).closest('tr')!
  expect(plain(row)).toContain('Reforma do apartamento 302, Alvenaria')
  expect(plain(row)).toContain('2,5')
  expect(plain(row)).toContain('R$ 500,00')
  type('Vencimento', '2027-01-08')
  click('Fechar 2,5 diárias')

  expect(plain(await screen.findByText(/conta a pagar criada/))).toContain('R$ 500,00')
  expect(await requests('POST /api/v1/work-logs/closing')).toEqual([
    {
      work_log_ids: ['d1', 'd2', 'd3'],
      fingerprint: 'a'.repeat(64),
      due_on: '2027-01-08',
    },
  ])
})

test('a preview that got old is loaded again', async () => {
  start('/diarias', {
    'POST /api/v1/work-logs/closing/preview': answer(200, preview),
    'POST /api/v1/work-logs/closing': problem(409, 'closing_changed'),
  })
  await screen.findByRole('rowheader', { name: /João Pereira/ })

  click('Fechar 2,5 diárias')

  expect((await screen.findByRole('alert')).textContent).toContain('mudou')
  await waitFor(async () =>
    expect(await requests('POST /api/v1/work-logs/closing/preview')).toHaveLength(2),
  )
})

test('a project with open logs is not finished, and the way out is one link', async () => {
  start('/obras/o1', {
    'POST /api/v1/projects/o1/status': problem(409, 'open_work_logs'),
    'GET /api/v1/finance/entries': answer(200, {
      items: [],
      total: 3,
      page: 1,
      page_size: 1,
      amount_total: '900.00',
    }),
  })
  await screen.findByRole('table')
  click('Mudar situação')
  const dialog = screen.getByRole('dialog')
  fireEvent.click(within(dialog).getByRole('radio', { name: /Concluir a obra/ }))
  // conta em aberto só avisa (RN-13)
  expect(plain(await within(dialog).findByText(/contas em aberto/))).toContain('3 contas em aberto')

  fireEvent.click(within(dialog).getByRole('button', { name: 'Concluir a obra' }))

  const alert = await within(dialog).findByRole('alert')
  expect(within(alert).getByRole('link', { name: 'Fechar as diárias' }).getAttribute('href')).toBe(
    '/diarias?obra=o1',
  )
})

test('an empty daily rate is asked for, and zero counts only when typed', async () => {
  start('/profissionais/novo', {
    'POST /api/v1/workers': answer(201, worker()),
    'GET /api/v1/workers': listOf([worker()]),
  })
  await screen.findByLabelText('Nome')
  type('Nome', 'João Pereira')
  click('Cadastrar profissional')

  expect(await screen.findByText('Escreva o valor. Se não houver, escreva 0.')).toBeTruthy()
  expect(await requests('POST /api/v1/workers')).toEqual([])
  type('Valor do dia', '0')
  click('Cadastrar profissional')
  await waitFor(async () =>
    expect(await requests('POST /api/v1/workers')).toMatchObject([{ daily_rate: '0.00' }]),
  )
})

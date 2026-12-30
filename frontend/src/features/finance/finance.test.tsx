// @vitest-environment jsdom
// Contas a pagar e a receber na tela: lista, lançamento, baixa, divisão e parcelas (RF-15, RF-16, RF-36).
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import { App } from '../../app/App'
import { referenceBudget } from '../../test/budgets'
import { answer, listOf, me, problem, requests, serve, server } from '../../test/fake-server'
import { entriesOf, entry } from '../../test/finance'
import { projectRow, referenceProject } from '../../test/projects'
import { click, open, prepareScreen, type } from '../../test/screen'

prepareScreen()

type Routes = Parameters<typeof serve>[0]

function start(path: string, routes: Routes = {}, role: Parameters<typeof me>[0] = 'owner') {
  serve({
    'GET /api/v1/me': answer(200, me(role)),
    'GET /api/v1/projects': listOf([projectRow()]),
    'GET /api/v1/projects/o1': answer(200, referenceProject()),
    'GET /api/v1/finance/entries/l1': answer(200, entry()),
    ...routes,
  })
  open(path)
  render(<App />)
}

const plain = (node: Element) => node.textContent!.replaceAll('\u00a0', ' ')
const asked = (path: string) =>
  server.mock.calls
    .map(([request]) => new URL((request as Request).url))
    .filter((url) => url.pathname === path)
    .at(-1)!.searchParams
const today = () => {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

// listas

test('the bills to pay come with what they are for, when and the sum', async () => {
  start('/financeiro', {
    'GET /api/v1/finance/entries': entriesOf(
      [entry({ id: 'l2', description: 'Areia', status: 'overdue', due_on: '2026-12-20' }), entry()],
      '2600.00',
    ),
  })

  const link = await screen.findByRole('link', { name: 'Material de alvenaria' })
  const row = plain(link.closest('li')!)
  expect(row).toContain('Depósito São Jorge')
  expect(row).toContain('Reforma do apartamento 302, Alvenaria')
  expect(row).toContain('Vence em 10/01/2099')
  expect(row).toContain('R$ 1.300,00')
  expect(plain(screen.getByRole('link', { name: 'Areia' }).closest('li')!)).toContain(
    'Venceu em 20/12/2026',
  )
  expect(plain(screen.getByText(/2 contas/))).toBe('2 contas em aberto, R$ 2.600,00 no total')
  expect(asked('/api/v1/finance/entries').get('direction')).toBe('payable')
  expect(asked('/api/v1/finance/entries').get('status')).toBe('open')
})

test('the manager only has the bills of projects', async () => {
  start('/financeiro', { 'GET /api/v1/finance/entries': entriesOf([entry()]) }, 'manager')

  await screen.findByRole('link', { name: 'Material de alvenaria' })

  expect(screen.queryByRole('link', { name: 'A receber' })).toBeNull()
  expect(screen.queryByRole('link', { name: 'Caixa' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Dar baixa em Material de alvenaria' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Baixar planilha' })).toBeNull()
})

test('a bill is settled from the list', async () => {
  start('/financeiro', {
    'GET /api/v1/finance/entries': entriesOf([entry()], '1300.00'),
    'POST /api/v1/finance/entries/l1/pay': answer(200, entry({ status: 'paid' })),
  })
  await screen.findByRole('link', { name: 'Material de alvenaria' })

  click('Dar baixa em Material de alvenaria')
  const dialog = screen.getByRole('dialog', { name: 'Dar baixa' })
  expect(plain(dialog)).toContain('R$ 1.300,00')
  expect(within(dialog).getByLabelText<HTMLInputElement>('Pago em').value).toBe(today())
  fireEvent.change(within(dialog).getByLabelText('Forma'), { target: { value: 'boleto' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Dar baixa' }))

  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(await requests('POST /api/v1/finance/entries/l1/pay')).toEqual([
    { paid_on: today(), payment_method: 'boleto' },
  ])
})

test('a future payment is refused next to the date', async () => {
  start('/financeiro', {
    'GET /api/v1/finance/entries': entriesOf([entry()]),
    'POST /api/v1/finance/entries/l1/pay': problem(422, 'validation_error', 'r', [
      { field: 'paid_on', code: 'future_day' },
    ]),
  })
  await screen.findByRole('link', { name: 'Material de alvenaria' })
  click('Dar baixa em Material de alvenaria')

  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Dar baixa' }))

  expect(await screen.findByText('Escolha hoje ou um dia que já passou.')).toBeTruthy()
})

test('the spreadsheet is asked with the session and saved with its name', async () => {
  start('/financeiro', {
    'GET /api/v1/finance/entries': entriesOf([entry()]),
    'GET /api/v1/exports/finance.csv': () => new Response('Tipo;Valor'),
  })
  await screen.findByRole('link', { name: 'Material de alvenaria' })
  const saved: string[] = []
  URL.createObjectURL = () => 'blob:x'
  URL.revokeObjectURL = () => undefined
  HTMLAnchorElement.prototype.click = function () {
    saved.push(this.download)
  }

  click('Baixar planilha')

  await waitFor(() => expect(saved).toEqual(['lancamentos.csv']))
})

// lançar

test('a cost is written down from the project, with its stage', async () => {
  start('/financeiro/nova?obra=o1', {
    'POST /api/v1/finance/entries': answer(201, { entries: [entry()] }),
    'GET /api/v1/finance/entries': entriesOf([entry()]),
  })
  const stages = await screen.findByLabelText<HTMLSelectElement>('Etapa')
  await waitFor(() => expect(stages.options.length).toBe(3))
  type('Descrição', 'Material de alvenaria')
  type('Valor total', '1.300')
  type('Vencimento', '2027-01-10')
  type('Etapa', 'e1')
  type('Fornecedor ou favorecido (opcional)', 'Depósito São Jorge')

  click('Lançar conta a pagar')

  await waitFor(async () =>
    expect(await requests('POST /api/v1/finance/entries')).toMatchObject([
      {
        direction: 'payable',
        project_id: 'o1',
        stage_id: 'e1',
        category: 'material',
        description: 'Material de alvenaria',
        counterparty: 'Depósito São Jorge',
        amount: '1300.00',
        due_on: '2027-01-10',
        installments: 1,
      },
    ]),
  )
  // volta para os lançamentos da obra de onde saiu
  await waitFor(() => expect(window.location.pathname).toBe('/obras/o1/lancamentos'))
})

test('a bill to receive opened from its own link starts as contract money', async () => {
  start('/financeiro/nova?tipo=receber', {
    'POST /api/v1/finance/entries': answer(201, { entries: [entry()] }),
    'GET /api/v1/finance/entries': entriesOf([]),
  })
  await screen.findByLabelText('Descrição')
  type('Descrição', 'Sinal da obra')
  type('Valor total', '500')

  click('Lançar conta a receber')

  await waitFor(async () =>
    expect(await requests('POST /api/v1/finance/entries')).toMatchObject([
      { direction: 'receivable', category: 'contract' },
    ]),
  )
})

test('installments are shown before they are written down', async () => {
  start('/financeiro/nova', {
    'POST /api/v1/finance/entries': answer(201, { entries: [] }),
    'GET /api/v1/finance/entries': entriesOf([]),
  })
  await screen.findByLabelText('Descrição')

  type('Valor total', '100')
  type('Vencimento', '2027-01-31')
  type('Parcelas', '3')

  expect(plain(screen.getByText(/1 de R\$/))).toBe(
    '1 de R$ 33,34 e 2 de R$ 33,33, uma por mês, a última em 31/03/2027.',
  )
})

test('the manager always says which project a bill belongs to', async () => {
  start('/financeiro/nova', { 'POST /api/v1/finance/entries': answer(201, {}) }, 'manager')
  await screen.findByLabelText('Descrição')
  expect(screen.queryByRole('radio', { name: 'A receber' })).toBeNull()
  type('Descrição', 'Areia')
  type('Valor total', '10')

  click('Lançar conta a pagar')

  expect(await screen.findByText('Escolha a obra.')).toBeTruthy()
  expect(await requests('POST /api/v1/finance/entries')).toEqual([])
})

// uma conta

test('an open bill can be settled, split, changed or canceled', async () => {
  const part = entry({ id: 'l9', amount: '400.00' })
  start('/financeiro/l1', { 'POST /api/v1/finance/entries/l1/split': answer(201, part) })
  await screen.findByRole('heading', { name: 'Material de alvenaria', level: 1 })
  expect(
    screen.getByRole('link', { name: 'Reforma do apartamento 302' }).getAttribute('href'),
  ).toBe('/obras/o1')
  for (const name of ['Dar baixa', 'Dividir', 'Cancelar conta']) {
    expect(screen.getByRole('button', { name })).toBeTruthy()
  }
  expect(screen.getByRole('link', { name: 'Editar' }).getAttribute('href')).toBe(
    '/financeiro/l1/editar',
  )

  click('Dividir')
  type('Valor da nova conta', '400')
  type('Vencimento da nova conta', '2027-02-10')
  expect(plain(screen.getByText(/Esta fica com/))).toBe('Esta fica com R$ 900,00.')
  click('Dividir em duas')

  await waitFor(async () =>
    expect(await requests('POST /api/v1/finance/entries/l1/split')).toMatchObject([
      { amount: '400.00', due_on: '2027-02-10' },
    ]),
  )
})

test('canceling asks why', async () => {
  start('/financeiro/l1', {
    'POST /api/v1/finance/entries/l1/cancel': answer(
      200,
      entry({ status: 'canceled', cancel_reason: 'Nota errada' }),
    ),
  })
  await screen.findByRole('button', { name: 'Cancelar conta' })
  click('Cancelar conta')
  const dialog = screen.getByRole('dialog', { name: 'Cancelar esta conta?' })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar conta' }))
  expect(within(dialog).getByText('Preencha este campo.')).toBeTruthy()

  type('Motivo', 'Nota errada')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar conta' }))

  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(screen.getByText('Nota errada')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Dar baixa' })).toBeNull()
})

test('a settled bill only goes back, and a bill of work logs is not split', async () => {
  const paid = entry({ status: 'paid', paid_on: '2026-12-12', payment_method: 'pix' })
  start('/financeiro/l1', {
    'GET /api/v1/finance/entries/l1': answer(200, paid),
    'POST /api/v1/finance/entries/l1/unpay': answer(200, entry({ origin: 'closing' })),
  })
  await screen.findByText('12/12/2026, por Pix')
  expect(screen.queryByRole('button', { name: 'Cancelar conta' })).toBeNull()

  click('Estornar baixa')
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: 'Estornar baixa' }),
  )

  expect(await screen.findByRole('button', { name: 'Dar baixa' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Dividir' })).toBeNull()
  expect(screen.getByText('Fechamento de diárias')).toBeTruthy()
})

test('a settled bill keeps its amount, project and category in the form', async () => {
  start('/financeiro/l1/editar', {
    'GET /api/v1/finance/entries/l1': answer(200, entry({ status: 'paid', paid_on: '2026-12-12' })),
    'PATCH /api/v1/finance/entries/l1': answer(200, entry()),
  })
  const amount = await screen.findByLabelText<HTMLInputElement>('Valor')
  expect(amount.disabled).toBe(true)
  expect(screen.getByLabelText<HTMLSelectElement>('Categoria').disabled).toBe(true)

  type('Descrição', 'Blocos e cimento')
  click('Salvar conta')

  await waitFor(async () =>
    expect(await requests('PATCH /api/v1/finance/entries/l1')).toEqual([
      {
        description: 'Blocos e cimento',
        counterparty: 'Depósito São Jorge',
        due_on: '2099-01-10',
      },
    ]),
  )
})

// parcelas do orçamento

test('the accepted total becomes installments, shown before they exist', async () => {
  const budget = referenceBudget({
    status: 'approved',
    sent_at: '2026-12-01T12:00:00Z',
    project: { id: 'o1', name: 'Reforma do apartamento 302', status: 'active' },
    can_generate_receivables: true,
  })
  start('/orcamentos/b1', {
    'GET /api/v1/budgets/b1': answer(200, budget),
    'GET /api/v1/budgets/b1/share-link': answer(200, { url: 'http://localhost/proposta#x' }),
    'POST /api/v1/budgets/b1/receivables': answer(201, { installment_group: 'g', entries: [] }),
    'GET /api/v1/finance/entries': entriesOf([]),
  })
  fireEvent.click(await screen.findByRole('button', { name: 'Gerar parcelas' }))
  const dialog = screen.getByRole('dialog', { name: 'Gerar as parcelas' })

  fireEvent.change(within(dialog).getByLabelText('Parcelas'), { target: { value: '3' } })
  fireEvent.change(within(dialog).getByLabelText('Primeiro vencimento'), {
    target: { value: '2027-01-10' },
  })
  expect(plain(dialog)).toContain('1 de R$ 2.733,34 e 2 de R$ 2.733,33')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Gerar parcelas' }))

  await waitFor(async () =>
    expect(await requests('POST /api/v1/budgets/b1/receivables')).toEqual([
      { count: 3, first_due_on: '2027-01-10' },
    ]),
  )
  await waitFor(() => expect(window.location.pathname).toBe('/obras/o1/lancamentos'))
})

// na obra

test('the project keeps both sides in order, with today between them', async () => {
  start('/obras/o1/lancamentos', {
    'GET /api/v1/finance/entries': entriesOf([
      entry({ id: 'a', due_on: '2026-12-10', status: 'paid', paid_on: '2026-12-10' }),
      entry({
        id: 'b',
        direction: 'receivable',
        category: 'contract',
        description: 'Reforma do apartamento 302',
        amount: '2733.33',
        installment_no: 2,
        installment_count: 3,
      }),
    ]),
  })

  const items = await screen.findAllByRole('listitem')
  const texts = items.map(plain).filter((text) => /R\$|Hoje/.test(text))
  expect(texts[0]).toContain('− R$ 1.300,00')
  expect(texts[1]).toMatch(/^Hoje/)
  expect(texts[2]).toContain('+ R$ 2.733,33')
  expect(texts[2]).toContain('Parcela 2 de 3')
  expect(screen.getByRole('link', { name: 'Lançar custo' }).getAttribute('href')).toBe(
    '/financeiro/nova?obra=o1',
  )
})

test('the edit form waits for what the server has now, never the old copy', async () => {
  start('/financeiro/l1')
  await screen.findByRole('heading', { name: 'Material de alvenaria', level: 1 })
  // a conta foi dividida: agora vale menos do que a cópia guardada
  serve({
    'GET /api/v1/me': answer(200, me('owner')),
    'GET /api/v1/projects': listOf([projectRow()]),
    'GET /api/v1/projects/o1': answer(200, referenceProject()),
    'GET /api/v1/finance/entries/l1': answer(200, entry({ amount: '600.00' })),
  })

  fireEvent.click(screen.getByRole('link', { name: 'Editar' }))

  const amount = await screen.findByLabelText<HTMLInputElement>(/^Valor/)
  expect(amount.value).toBe('600,00')
})

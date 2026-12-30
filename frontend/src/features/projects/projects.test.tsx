// @vitest-environment jsdom
// A obra na tela: lista, visão geral, etapas, aditivos, pedidos e acesso (RF-11 a RF-14, RF-26, RF-39).
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { App } from '../../app/App'
import { referenceBudget } from '../../test/budgets'
import { answer, listOf, me, problem, requests, serve } from '../../test/fake-server'
import { entriesOf } from '../../test/finance'
import { fieldProject, projectRow, referenceProject, stage } from '../../test/projects'
import { referenceResult } from '../../test/results'
import { click, open, prepareScreen, type } from '../../test/screen'

prepareScreen()

type Routes = Parameters<typeof serve>[0]

function start(path: string, routes: Routes = {}, role: Parameters<typeof me>[0] = 'manager') {
  serve({
    'GET /api/v1/me': answer(200, me(role)),
    'GET /api/v1/projects/o1': answer(200, referenceProject()),
    'GET /api/v1/projects/o1/result': answer(200, referenceResult()),
    'GET /api/v1/finance/entries': entriesOf([]),
    ...routes,
  })
  open(path)
  render(<App />)
}

const plain = (node: Element) => node.textContent!.replaceAll('\u00a0', ' ')

// lista

test('the list shows how far each project went and what it is worth', async () => {
  start('/obras', {
    'GET /api/v1/projects': listOf([
      projectRow(),
      projectRow({ id: 'o2', name: 'Fachada', overdue: true, progress: null }),
    ]),
  })

  const link = await screen.findByRole('link', { name: 'Reforma do apartamento 302' })
  expect(link.getAttribute('href')).toBe('/obras/o1')
  const [first, second] = screen.getAllByRole('listitem').filter((item) => item.querySelector('b'))
  expect(plain(first!)).toContain('Feito 21%')
  expect(plain(first!)).toContain('R$ 8.200,00')
  expect(plain(first!)).toContain('Ativa')
  expect(plain(second!)).toContain('Entrega vencida')
  expect(plain(second!)).toContain('Sem etapas ainda')
})

test('the first project comes from an accepted budget or from a form', async () => {
  start('/obras', { 'GET /api/v1/projects': listOf([]) })

  expect(await screen.findByText('Nenhuma obra ainda')).toBeTruthy()
  expect(screen.getAllByRole('link', { name: 'Cadastrar obra' })[0]!.getAttribute('href')).toBe(
    '/obras/nova',
  )
})

test('the field sees its projects without any amount', async () => {
  const row = projectRow({ contracted: undefined, planned_cost: undefined })
  start('/obras', { 'GET /api/v1/projects': listOf([row]) }, 'field')

  await screen.findByRole('link', { name: 'Reforma do apartamento 302' })

  expect(screen.queryByText(/R\$/)).toBeNull()
  expect(screen.queryByRole('link', { name: 'Cadastrar obra' })).toBeNull()
})

// visão geral

test('the overview tells the stages, what was spent and what is left', async () => {
  start('/obras/o1', {}, 'owner')

  const table = await screen.findByRole('table')
  await waitFor(() =>
    expect(plain(within(table).getAllByRole('row')[1]!)).toContain('59% de R$ 3.200,00'),
  )
  const rows = within(table).getAllByRole('row').map(plain)
  expect(rows).toHaveLength(3)
  expect(rows[1]).toContain('Atenção: custo 19 pontos à frente do progresso')
  expect(rows[1]).toContain('R$ 1.900,00')
  expect(rows[2]).toContain('Nenhum custo lançado ainda')
  // o aviso no alto diz qual etapa, e leva até ela
  const notice = screen.getByRole('link', { name: /Alvenaria pede atenção/ })
  expect(notice.getAttribute('href')).toBe('#etapa-e1')
  const accounts = plain(screen.getByRole('region', { name: 'Contas da obra' }))
  expect(accounts).toContain('RecebidoR$ 2.733,34')
  expect(accounts).toContain('PagoR$ 1.300,00')
  expect(accounts).toContain('Lucro realizadoR$ 1.433,34')
  expect(accounts).toContain('ContratadoR$ 8.200,00')
  expect(accounts).toContain('Custo previstoR$ 6.200,00')
  expect(accounts).toContain('24,39%')
  expect(accounts).toContain('R$ 1.900,00 já estão comprometidos')
  expect(screen.getByText('Progresso informado em 27/12/2026')).toBeTruthy()
})

test('each number leads to the entries behind it', async () => {
  start('/obras/o1', {}, 'owner')
  const accounts = await screen.findByRole('region', { name: 'Contas da obra' })
  await waitFor(() => expect(plain(accounts)).toContain('Recebido'))

  const to = (name: string) => within(accounts).getByRole('link', { name }).getAttribute('href')
  expect(to('Recebido')).toBe('/obras/o1/lancamentos?ver=recebidos')
  expect(to('Pago')).toBe('/obras/o1/lancamentos?ver=pagos')
  expect(
    screen
      .getByRole('link', { name: 'R$\u00a01.900,00 comprometidos em Alvenaria' })
      .getAttribute('href'),
  ).toBe('/obras/o1/lancamentos?ver=custos&etapa=e1')
})

test('the manager sees the cost and the margin, not what was received', async () => {
  const { received, realized_profit, contract_receivables_gap, ...rest } = referenceResult()
  expect([received, realized_profit, contract_receivables_gap]).toHaveLength(3)
  start('/obras/o1', { 'GET /api/v1/projects/o1/result': answer(200, rest) })

  const accounts = await screen.findByRole('region', { name: 'Contas da obra' })
  await waitFor(() => expect(plain(accounts)).toContain('Margem projetada'))
  expect(plain(accounts)).not.toContain('Recebido')
  expect(plain(accounts)).not.toContain('Lucro realizado')
})

test('a cost over the plan, or without a stage, changes what the sum shows', async () => {
  start(
    '/obras/o1',
    {
      'GET /api/v1/projects/o1/result': answer(
        200,
        referenceResult({
          committed: '7000.00',
          projected_margin: '14.63',
          unstaged_cost: '300.00',
          contract_receivables_gap: '1066.64',
        }),
      ),
    },
    'owner',
  )

  const accounts = await screen.findByRole('region', { name: 'Contas da obra' })
  await waitFor(() => expect(plain(accounts)).toContain('Custo comprometidoR$ 7.000,00'))
  expect(plain(accounts)).toContain('14,63%')
  expect(plain(accounts)).toContain('No contrato, a margem prevista era 24,39%')
  expect(plain(accounts)).toContain('R$ 1.066,64 parcelados a mais que o contratado')
  const table = screen.getByRole('table')
  expect(plain(within(table).getAllByRole('row').at(-1)!)).toContain('Sem etapa')
  expect(plain(within(table).getAllByRole('row').at(-1)!)).toContain('R$ 300,00')
})

test('only the allowed situations are offered, with what each one does', async () => {
  const project = referenceProject()
  start('/obras/o1', {
    'POST /api/v1/projects/o1/status': answer(200, {
      ...project,
      status: 'paused',
      next_statuses: ['active', 'completed', 'canceled'],
    }),
  })
  await screen.findByRole('table')

  click('Mudar situação')
  const dialog = screen.getByRole('dialog', { name: 'Mudar a situação da obra' })
  expect(within(dialog).getAllByRole('radio')).toHaveLength(3)
  expect(dialog.textContent).toContain('não pode ser reaberta')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Pausar a obra' }))

  expect(await screen.findByText('Pausada')).toBeTruthy()
  expect(await requests('POST /api/v1/projects/o1/status')).toEqual([{ status: 'paused' }])
})

test('a refused change says why and stays open', async () => {
  start('/obras/o1', { 'POST /api/v1/projects/o1/status': problem(409, 'invalid_transition') })
  await screen.findByRole('table')
  click('Mudar situação')

  click('Pausar a obra')

  expect((await screen.findByRole('alert')).textContent).toContain('Atualize a página')
})

test('the data of a project from a budget does not offer the contract amount', async () => {
  start('/obras/o1', { 'PATCH /api/v1/projects/o1': answer(200, referenceProject()) })
  await screen.findByRole('table')

  click('Editar dados')

  expect(screen.queryByLabelText('Contratado fora do ObraFlux')).toBeNull()
  type('Nome', 'Reforma do 302')
  click('Salvar dados')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(await requests('PATCH /api/v1/projects/o1')).toMatchObject([{ name: 'Reforma do 302' }])
})

// etapas

test('the progress of a stage is saved when the tape is let go', async () => {
  const changed = referenceProject({ progress: '25.81', stages: [stage({ progress: 50 })] })
  start('/obras/o1/etapas', {
    'PATCH /api/v1/projects/o1/stages/e1/progress': answer(200, changed),
  })
  const tape = await screen.findByRole<HTMLInputElement>('slider', {
    name: 'Progresso de Alvenaria',
  })

  fireEvent.change(tape, { target: { value: '49' } })
  fireEvent.change(tape, { target: { value: '50' } })
  fireEvent.blur(tape)

  expect(await screen.findByText('Salvo')).toBeTruthy()
  expect(await requests('PATCH /api/v1/projects/o1/stages/e1/progress')).toEqual([{ progress: 50 }])
})

test('a quick release saves where the finger left, not the last move before it', async () => {
  start('/obras/o1/etapas', {
    'PATCH /api/v1/projects/o1/stages/e1/progress': answer(200, referenceProject()),
  })
  const tape = await screen.findByRole('slider', { name: 'Progresso de Alvenaria' })
  const pull = tape.closest('.pull')!
  const ruler = pull.querySelector('.ruler')!
  ruler.setPointerCapture = vi.fn()
  vi.spyOn(pull.querySelector('.ruler-scale')!, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    width: 100,
  } as DOMRect)

  // os três no mesmo instante, antes de a tela redesenhar
  act(() => {
    fireEvent.pointerDown(ruler, { button: 0, pointerId: 1, clientX: 40 })
    fireEvent.pointerMove(ruler, { pointerId: 1, clientX: 65 })
    fireEvent.pointerUp(ruler, { pointerId: 1, clientX: 70 })
  })

  await waitFor(async () =>
    expect(await requests('PATCH /api/v1/projects/o1/stages/e1/progress')).toEqual([
      { progress: 70 },
    ]),
  )
})

test('pulling again while the first is being saved keeps the last one', async () => {
  const answers = [50, 70].map((progress) =>
    answer(200, referenceProject({ stages: [stage({ progress })] })),
  )
  let letGo = () => {}
  const first = new Promise<void>((resolve) => (letGo = resolve))
  start('/obras/o1/etapas', {
    'PATCH /api/v1/projects/o1/stages/e1/progress': async () => {
      const reply = answers.shift()!
      if (answers.length === 1) await first
      return reply()
    },
  })
  const tape = await screen.findByRole<HTMLInputElement>('slider', {
    name: 'Progresso de Alvenaria',
  })

  for (const value of ['50', '70']) {
    fireEvent.change(tape, { target: { value } })
    fireEvent.blur(tape)
  }
  letGo()

  expect(await screen.findByText('Salvo')).toBeTruthy()
  expect(tape.value).toBe('70')
  expect(await requests('PATCH /api/v1/projects/o1/stages/e1/progress')).toEqual([
    { progress: 50 },
    { progress: 70 },
  ])
})

test('letting go where it was saves nothing', async () => {
  start('/obras/o1/etapas')
  const tape = await screen.findByRole('slider', { name: 'Progresso de Alvenaria' })

  fireEvent.blur(tape)

  expect(await requests('PATCH /api/v1/projects/o1/stages/e1/progress')).toEqual([])
})

test('a progress that was not saved goes back and says so', async () => {
  start('/obras/o1/etapas', {
    'PATCH /api/v1/projects/o1/stages/e1/progress': problem(409, 'project_closed'),
  })
  const tape = await screen.findByRole<HTMLInputElement>('slider', {
    name: 'Progresso de Alvenaria',
  })

  fireEvent.change(tape, { target: { value: '90' } })
  fireEvent.blur(tape)

  expect((await screen.findByRole('alert')).textContent).toContain('concluída ou cancelada')
  expect(tape.value).toBe('40')
})

test('when the second pull fails, the tape stays at what the first one saved', async () => {
  const answers = [
    answer(200, referenceProject({ stages: [stage({ progress: 50 })] })),
    problem(500, 'internal_error'),
  ]
  let letGo = () => {}
  const first = new Promise<void>((resolve) => (letGo = resolve))
  start('/obras/o1/etapas', {
    'PATCH /api/v1/projects/o1/stages/e1/progress': async () => {
      const reply = answers.shift()!
      if (answers.length === 1) await first
      return reply()
    },
  })
  const tape = await screen.findByRole<HTMLInputElement>('slider', {
    name: 'Progresso de Alvenaria',
  })

  for (const value of ['50', '70']) {
    fireEvent.change(tape, { target: { value } })
    fireEvent.blur(tape)
  }
  letGo()

  expect(await screen.findByRole('alert')).toBeTruthy()
  await waitFor(() => expect(tape.value).toBe('50'))
})

test('a closed project shows the tapes without letting them move', async () => {
  start('/obras/o1/etapas', {
    'GET /api/v1/projects/o1': answer(
      200,
      referenceProject({ status: 'completed', completed_on: '2026-12-28', next_statuses: [] }),
    ),
  })

  const tape = await screen.findByRole<HTMLInputElement>('slider', {
    name: 'Progresso de Alvenaria',
  })
  expect(tape.disabled).toBe(true)
  expect(screen.queryByRole('button', { name: 'Editar etapas' })).toBeNull()
})

test('stages are renamed, dated and added; what came from the budget keeps its cost', async () => {
  start('/obras/o1/etapas', {
    'PUT /api/v1/projects/o1/stages': answer(200, referenceProject()),
  })
  await screen.findByRole('slider', { name: 'Progresso de Alvenaria' })

  click('Editar etapas')
  const rows = screen.getAllByLabelText<HTMLInputElement>('Nome da etapa')
  expect(rows.map((row) => row.value)).toEqual(['Alvenaria', 'Revestimento'])
  expect(screen.getAllByLabelText<HTMLInputElement>('Custo previsto')[0]!.disabled).toBe(true)
  expect(screen.queryByRole('button', { name: 'Tirar Alvenaria' })).toBeNull()
  fireEvent.change(rows[0]!, { target: { value: 'Alvenaria e reboco' } })
  click('Adicionar etapa')
  fireEvent.change(screen.getAllByLabelText('Nome da etapa')[2]!, { target: { value: 'Limpeza' } })
  fireEvent.change(screen.getAllByLabelText('Custo previsto')[2]!, { target: { value: '300' } })
  click('Salvar etapas')

  await screen.findByRole('button', { name: 'Editar etapas' })
  const [body] = (await requests('PUT /api/v1/projects/o1/stages')) as { stages: object[] }[]
  expect(body!.stages).toMatchObject([
    { id: 'e1', name: 'Alvenaria e reboco', starts_on: '2026-12-01', due_on: '2099-01-15' },
    { id: 'e2', name: 'Revestimento' },
    { name: 'Limpeza', planned_cost: '300.00' },
  ])
  expect(body!.stages[0]).not.toHaveProperty('planned_cost')
})

test('what the server refused in a stage is told next to the field', async () => {
  start('/obras/o1/etapas', {
    'PUT /api/v1/projects/o1/stages': problem(422, 'validation_error', 'r', [
      { field: 'stages.1.due_on', code: 'due_before_start' },
    ]),
  })
  await screen.findByRole('slider', { name: 'Progresso de Alvenaria' })
  click('Editar etapas')

  click('Salvar etapas')

  expect(await screen.findByText('A entrega precisa vir depois do começo.')).toBeTruthy()
  expect(screen.getAllByLabelText('Entrega')[1]!.getAttribute('aria-invalid')).toBe('true')
})

// aditivos e pedidos

const row = (changes: object) => ({
  id: 'b1',
  number: 14,
  revision: 1,
  title: 'Reforma do apartamento 302',
  client_name: 'Marina Costa',
  kind: 'contract',
  project_id: 'o1',
  status: 'approved',
  expired: false,
  valid_until: '2026-12-08',
  price_total: '8200.00',
  updated_at: '2026-12-01T12:00:00Z',
  ...changes,
})

test('addenda show how each one moves the contract', async () => {
  start('/obras/o1/aditivos', {
    'GET /api/v1/budgets': listOf([
      row({ id: 'b3', kind: 'suppression', title: 'Menos porcelanato', price_total: '1066.64' }),
      row({
        id: 'b2',
        kind: 'addition',
        title: 'Piso novo',
        status: 'sent',
        price_total: '900.00',
      }),
      row({}),
    ]),
  })

  const link = await screen.findByRole('link', { name: 'Menos porcelanato' })
  expect(link.getAttribute('href')).toBe('/orcamentos/b3')
  const items = screen.getAllByRole('listitem').filter((item) => item.querySelector('b'))
  expect(items.map((item) => plain(item.querySelector('b')!))).toEqual([
    '− R$ 1.066,64',
    '+ R$ 900,00',
    'R$ 8.200,00',
  ])
  expect(items[1]!.textContent).toContain('Ainda não mudou o contrato')
})

test('a suppression starts from the project and goes on in the editor', async () => {
  const budget = referenceBudget({
    id: 'b9',
    kind: 'suppression',
    title: 'Menos porcelanato',
    project: { id: 'o1', name: 'Reforma do apartamento 302', status: 'active' },
    stages: [],
  })
  start('/obras/o1/aditivos', {
    'GET /api/v1/budgets': listOf([]),
    'POST /api/v1/projects/o1/addenda': answer(201, budget),
    'GET /api/v1/budgets/b9': answer(200, budget),
  })
  click(
    await screen.findByRole('button', { name: 'Criar supressão' }).then(() => 'Criar supressão'),
  )

  type('O que sai da obra', 'Menos porcelanato')
  click('Continuar')

  expect(await screen.findByRole('heading', { name: 'Menos porcelanato', level: 1 })).toBeTruthy()
  const [sent] = await requests('POST /api/v1/projects/o1/addenda')
  expect(sent).toMatchObject({ kind: 'suppression', title: 'Menos porcelanato' })
})

test('a request of the client is written down and answered', async () => {
  const wish = {
    id: 'p1',
    description: 'Trocar o piso da varanda',
    requested_on: '2026-12-20',
    status: 'open',
  }
  start('/obras/o1/alteracoes', {
    'GET /api/v1/projects/o1/change-requests': answer(200, { items: [wish] }),
    'POST /api/v1/projects/o1/change-requests': answer(201, wish),
    'PATCH /api/v1/change-requests/p1': answer(200, { ...wish, status: 'declined' }),
  })
  expect(await screen.findByText('Trocar o piso da varanda')).toBeTruthy()

  type('O que o cliente pediu', 'Pintar o teto')
  click('Anotar pedido')
  await waitFor(async () =>
    expect(await requests('POST /api/v1/projects/o1/change-requests')).toMatchObject([
      { description: 'Pintar o teto' },
    ]),
  )
  click('Não vai fazer')

  await waitFor(async () =>
    expect(await requests('PATCH /api/v1/change-requests/p1')).toEqual([{ status: 'declined' }]),
  )
})

test('an addendum born from a request carries it along', async () => {
  const budget = referenceBudget({ id: 'b9', kind: 'addition', title: 'Trocar o piso', stages: [] })
  start('/obras/o1/alteracoes', {
    'GET /api/v1/projects/o1/change-requests': answer(200, {
      items: [
        { id: 'p1', description: 'Trocar o piso', requested_on: '2026-12-20', status: 'open' },
      ],
    }),
    'POST /api/v1/projects/o1/addenda': answer(201, budget),
    'GET /api/v1/budgets/b9': answer(200, budget),
  })
  await screen.findByText('Trocar o piso')

  click('Fazer aditivo')
  click('Continuar')

  await screen.findByRole('heading', { name: 'Trocar o piso', level: 1 })
  expect(await requests('POST /api/v1/projects/o1/addenda')).toMatchObject([
    { kind: 'addition', title: 'Trocar o piso', change_request_id: 'p1' },
  ])
})

// acesso de campo

test('who from the field sees this project is a list of ticks', async () => {
  const people = (has: boolean) => ({
    items: [{ membership_id: 'm9', name: 'Carlos Souza', has_access: has }],
  })
  start('/obras/o1/acesso', {
    'GET /api/v1/projects/o1/members': answer(200, people(false)),
    'PUT /api/v1/projects/o1/members': answer(200, people(true)),
  })
  const tick = await screen.findByRole<HTMLInputElement>('checkbox', { name: 'Carlos Souza' })
  expect(tick.checked).toBe(false)

  fireEvent.click(tick)

  expect(tick.checked).toBe(true) // na hora, sem esperar a resposta
  expect(await screen.findByText('Salvo')).toBeTruthy()
  expect(await requests('PUT /api/v1/projects/o1/members')).toEqual([{ membership_ids: ['m9'] }])
})

test('an access that was not saved goes back to what the server has', async () => {
  start('/obras/o1/acesso', {
    'GET /api/v1/projects/o1/members': answer(200, {
      items: [{ membership_id: 'm9', name: 'Carlos Souza', has_access: false }],
    }),
    'PUT /api/v1/projects/o1/members': problem(503, 'busy'),
  })
  const tick = await screen.findByRole<HTMLInputElement>('checkbox', { name: 'Carlos Souza' })

  fireEvent.click(tick)

  expect((await screen.findByRole('alert')).textContent).toContain('Outra ação')
  await waitFor(() => expect(tick.checked).toBe(false))
})

// obra nova e obra do orçamento

test('a project already running is registered with what was agreed before', async () => {
  const project = referenceProject({ id: 'o9', name: 'Fachada do prédio', stages: [] })
  start('/obras/nova', {
    'GET /api/v1/clients': listOf([{ id: 'c1', name: 'Café Mirante', email: null }]),
    'POST /api/v1/projects': (request) => {
      void request
      return Promise.resolve(answer(201, project)())
    },
  })
  fireEvent.click(await screen.findByRole('button', { name: 'Café Mirante' }))
  type('Nome da obra', 'Fachada do prédio')
  type('Valor contratado', '50.000')

  click('Cadastrar obra')

  await waitFor(async () =>
    expect(await requests('POST /api/v1/projects')).toMatchObject([
      {
        client_id: 'c1',
        name: 'Fachada do prédio',
        base_contract_amount: '50000.00',
        status: 'active',
      },
    ]),
  )
})

test('an accepted budget becomes a project in one click', async () => {
  const budget = referenceBudget({ status: 'approved', sent_at: '2026-12-01T12:00:00Z' })
  start('/orcamentos/b1', {
    'GET /api/v1/budgets/b1': answer(200, budget),
    'GET /api/v1/budgets/b1/share-link': answer(200, { url: 'http://localhost/proposta#x' }),
    'POST /api/v1/budgets/b1/start-project': answer(200, referenceProject({ status: 'planned' })),
  })

  fireEvent.click(await screen.findByRole('button', { name: 'Iniciar obra' }))
  const dialog = screen.getByRole('dialog', { name: 'Iniciar a obra' })
  fireEvent.change(within(dialog).getByLabelText('Entrega prevista (opcional)'), {
    target: { value: '2027-02-26' },
  })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Iniciar obra' }))

  expect(await screen.findByRole('region', { name: 'Contas da obra' })).toBeTruthy()
  expect(await requests('POST /api/v1/budgets/b1/start-project')).toMatchObject([
    { name: 'Reforma do apartamento 302', due_on: '2027-02-26' },
  ])
})

test('a budget that is already a project leads to it', async () => {
  const budget = referenceBudget({
    status: 'approved',
    sent_at: '2026-12-01T12:00:00Z',
    project: { id: 'o1', name: 'Reforma do apartamento 302', status: 'active' },
  })
  start('/orcamentos/b1', {
    'GET /api/v1/budgets/b1': answer(200, budget),
    'GET /api/v1/budgets/b1/share-link': answer(200, { url: 'http://localhost/proposta#x' }),
  })

  const link = await screen.findByRole('link', { name: 'Abrir a obra' })
  expect(link.getAttribute('href')).toBe('/obras/o1')
  expect(screen.queryByRole('button', { name: 'Iniciar obra' })).toBeNull()
})

// a supressão no editor

test('a suppression points at the stages of the project', async () => {
  const budget = referenceBudget({
    kind: 'suppression',
    title: 'Menos porcelanato',
    project: { id: 'o1', name: 'Reforma do apartamento 302', status: 'active' },
    stages: [{ id: 's1', name: '', target_stage_id: null, cost: '0.00', price: '0.00', items: [] }],
  })
  start('/orcamentos/b1', {
    'GET /api/v1/budgets/b1': answer(200, budget),
    'PUT /api/v1/budgets/b1': answer(200, budget),
  })
  await screen.findByRole('heading', { name: 'Menos porcelanato', level: 1 })
  expect(screen.getByRole('link', { name: 'Aditivos da obra' }).getAttribute('href')).toBe(
    '/obras/o1/aditivos',
  )
  expect(screen.getByText('Valor a abater')).toBeTruthy()

  const choice = await screen.findByLabelText<HTMLSelectElement>('Etapa da obra')
  await waitFor(() => expect(choice.options.length).toBe(3))
  fireEvent.change(choice, { target: { value: 'e2' } })
  click('Salvar')

  await waitFor(async () =>
    expect(await requests('PUT /api/v1/budgets/b1')).toMatchObject([
      { stages: [{ id: 's1', name: 'Revestimento', target_stage_id: 'e2' }] },
    ]),
  )
})

// campo

test('the field opens the project, moves the tape and sees no amount', async () => {
  start(
    '/obras/o1',
    {
      'GET /api/v1/projects/o1': answer(200, fieldProject()),
      'PATCH /api/v1/projects/o1/stages/e1/progress': answer(200, fieldProject()),
    },
    'field',
  )

  const tape = await screen.findByRole('slider', { name: 'Progresso de Alvenaria' })
  fireEvent.change(tape, { target: { value: '45' } })
  fireEvent.blur(tape)

  expect(await requests('PATCH /api/v1/projects/o1/stages/e1/progress')).toEqual([{ progress: 45 }])
  expect(screen.queryByText(/R\$/)).toBeNull()
  expect(screen.queryByRole('button', { name: 'Mudar situação' })).toBeNull()
  expect(screen.getByText('Rua das Palmeiras, 302')).toBeTruthy()
})

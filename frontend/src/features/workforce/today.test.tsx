// @vitest-environment jsdom
// Hoje, composição B: a trena e a equipe de cada etapa, e um só "Salvar o dia" (docs/telas/hoje.md).
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { App } from '../../app/App'
import { answer, company, held, listOf, me, problem, requests, serve } from '../../test/fake-server'
import { fieldProject, projectRow } from '../../test/projects'
import { click, open, prepareScreen } from '../../test/screen'
import { dayLog, daySheet, dayWorker } from '../../test/workforce'

prepareScreen()
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 30, 16, 42), toFake: ['Date'] })
})

type Routes = Parameters<typeof serve>[0]
const BATCH = 'POST /api/v1/work-logs/batch'
const PROGRESS = 'PATCH /api/v1/projects/o1/stages/e1/progress'

function start(routes: Routes = {}, path = '/hoje', role: Parameters<typeof me>[0] = 'field') {
  const row = projectRow({ contracted: undefined, planned_cost: undefined })
  serve({
    'GET /api/v1/me': answer(200, me(role)),
    'GET /api/v1/projects': listOf([row]),
    'GET /api/v1/projects/o1': answer(200, fieldProject()),
    'GET /api/v1/work-logs/day': answer(200, daySheet()),
    ...routes,
  })
  open(path)
  render(<App />)
}

const stageOf = (name: string) =>
  screen
    .getAllByRole('group')
    .find((item) => item.tagName === 'DETAILS' && item.textContent!.startsWith(name))!
const add = (who: string, stage = 'Alvenaria') =>
  fireEvent.click(
    within(stageOf(stage)).getByRole('button', {
      name: `Somar meia diária a ${who}`,
      hidden: true,
    }),
  )
const take = (who: string, stage = 'Alvenaria') =>
  fireEvent.click(
    within(stageOf(stage)).getByRole('button', {
      name: `Tirar meia diária de ${who}`,
      hidden: true,
    }),
  )
const bar = () => document.querySelector('.save-bar')!.textContent
/** O celular volta do bolso: as listas velhas são pedidas de novo. */
function comeBack(at: string) {
  vi.setSystemTime(new Date(at))
  act(() => void window.dispatchEvent(new Event('visibilitychange')))
}

test('the field starts here, with the only project it has and no amount', async () => {
  start({}, '/')

  await screen.findByRole('heading', { name: 'Hoje', level: 1 })
  await screen.findByText('Reforma do apartamento 302')
  expect(window.location.pathname).toBe('/hoje')
  expect(screen.queryByLabelText('Obra')).toBeNull() // uma só: não há o que escolher
  expect(await screen.findByText('Nada marcado ainda')).toBeTruthy()
  expect(screen.queryByText(/R\$/)).toBeNull()
  // quem não foi atribuído não aparece até ser chamado (RN-35)
  expect(screen.queryAllByText('Marcos Lima')).toHaveLength(0)
})

test('the day goes in one request, and the progress of what moved in another', async () => {
  const saved = daySheet({ logs: [dayLog('w1', 'e1', '1'), dayLog('w2', 'e1', '0.5')] })
  start({
    [BATCH]: answer(200, saved),
    [PROGRESS]: answer(200, fieldProject()),
  })
  await screen.findByText('Nada marcado ainda')
  add('João Pereira')
  add('João Pereira')
  add('Carlos Souza')
  const tape = within(stageOf('Alvenaria')).getByRole('slider')
  fireEvent.change(tape, { target: { value: '45' } })
  expect(bar()).toContain('1,5 diárias e Alvenaria em 45%')

  click('Salvar o dia')

  expect(await screen.findByText('Salvo às 16:42')).toBeTruthy()
  expect(await requests(BATCH)).toEqual([
    {
      project_id: 'o1',
      work_date: '2026-12-30',
      logs: [
        { worker_id: 'w1', stage_id: 'e1', day_fraction: '1' },
        { worker_id: 'w2', stage_id: 'e1', day_fraction: '0.5' },
      ],
    },
  ])
  expect(await requests(PROGRESS)).toEqual([{ progress: 45 }])
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Tudo salvo' }).disabled).toBe(true)
})

test('nobody passes a day and a half, and the screen says why', async () => {
  start({
    'GET /api/v1/work-logs/day': answer(200, daySheet({ logs: [dayLog('w1', 'e2', '1')] })),
  })
  await screen.findByText('1 diária já salva')

  add('João Pereira')

  const row = within(stageOf('Alvenaria')).getByText('João Pereira').closest('li')!
  expect(row.textContent).toContain('Tem 1 em outra etapa hoje')
  expect(row.textContent).toContain('Uma diária e meia é o máximo por dia nesta obra')
  const more = within(row).getByRole<HTMLButtonElement>('button', { name: /^Somar/ })
  expect(more.disabled).toBe(true)
})

test('work in another project is a warning, without its name', async () => {
  start({
    'GET /api/v1/work-logs/day': answer(
      200,
      daySheet({ workers: [dayWorker({ elsewhere: '1' })] }),
    ),
  })
  await screen.findByText('Nada marcado ainda')
  expect(screen.queryByText(/em outra obra/)).toBeNull()

  add('João Pereira')
  add('João Pereira')

  expect(
    within(stageOf('Alvenaria')).getByText(
      'Já tem uma diária hoje em outra obra: com esta, passa de uma e meia.',
    ),
  ).toBeTruthy()
})

test('someone else who worked is called into the list', async () => {
  start()
  await screen.findByText('Nada marcado ainda')

  click('Adicionar profissional')
  fireEvent.click(
    within(screen.getByRole('dialog', { name: 'Quem mais trabalhou?' })).getByRole('button', {
      name: /Marcos Lima/,
    }),
  )

  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  add('Marcos Lima')
  expect(bar()).toContain('0,5 diária')
})

test('without a connection nothing is lost, and saving again sends only what is missing', async () => {
  start({
    [BATCH]: () => Promise.reject(new TypeError('sem rede')) as never,
    [PROGRESS]: answer(200, fieldProject()),
  })
  await screen.findByText('Nada marcado ainda')
  add('João Pereira')
  fireEvent.change(within(stageOf('Alvenaria')).getByRole('slider'), { target: { value: '45' } })

  click('Salvar o dia')

  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toContain('Sem conexão: as diárias não foram salvas.')
  expect(alert.textContent).toContain('O que você marcou continua aqui.')
  expect(bar()).toContain('0,5 diária')
  expect(bar()).not.toContain('45%') // o progresso já foi
  serve({ [BATCH]: answer(200, daySheet({ logs: [dayLog('w1', 'e1', '0.5')] })) })
  click('Salvar o dia')
  expect(await screen.findByText('Salvo às 16:42')).toBeTruthy()
})

test('what the server refused is told, and the marks stay', async () => {
  start({ [BATCH]: problem(403, 'log_of_other') })
  await screen.findByText('Nada marcado ainda')
  add('João Pereira')

  click('Salvar o dia')

  expect((await screen.findByRole('alert')).textContent).toContain('registrou')
  expect(bar()).toContain('0,5 diária')
})

test('closed logs and logs of others show their value without buttons', async () => {
  start({
    'GET /api/v1/work-logs/day': answer(
      200,
      daySheet({
        logs: [
          dayLog('w1', 'e1', '1', { closed: true, editable: false }),
          dayLog('w2', 'e1', '1', { editable: false }),
        ],
      }),
    ),
  })
  await screen.findByText('2 diárias já salvas')

  const rows = within(stageOf('Alvenaria')).getAllByRole('listitem')
  expect(rows[0]!.textContent).toContain('Fechada')
  expect(rows[1]!.textContent).toContain('Registrada por outra pessoa')
  for (const row of rows) expect(within(row).queryByRole('button')).toBeNull()
})

test('a paused project takes no work', async () => {
  start({
    'GET /api/v1/projects/o1': answer(200, fieldProject({ status: 'paused' })),
  })

  expect(
    await screen.findByText('Esta obra não recebe diária enquanto estiver pausada'),
  ).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Salvar o dia' })).toBeNull()
})

test('a past day has the crew and not the tape, and goes back a week at most', async () => {
  start({}, '/hoje?dia=2026-12-28')

  await screen.findByText('Nada marcado ainda')

  const day = screen.getByLabelText<HTMLInputElement>('Dia')
  expect([day.min, day.max, day.value]).toEqual(['2026-12-23', '2026-12-30', '2026-12-28'])
  expect(screen.queryByRole('slider')).toBeNull()
  expect(screen.getByText('O progresso é sempre o de hoje.')).toBeTruthy()
})

test('what is marked while the day is being saved stays marked', async () => {
  const slow = held()
  start({ [BATCH]: slow.reply })
  await screen.findByText('Nada marcado ainda')
  add('João Pereira')
  add('João Pereira')
  click('Salvar o dia')
  await screen.findByRole('button', { name: 'Salvando…' })

  // enquanto o servidor pensa: João não veio, e Carlos veio
  take('João Pereira')
  take('João Pereira')
  add('Carlos Souza')
  slow.respond(answer(200, daySheet({ logs: [dayLog('w1', 'e1', '1')] })))

  await screen.findByRole('button', { name: 'Salvar o dia' })
  expect(bar()).toContain('0,5 diária')
  expect(bar()).not.toContain('Salvo')
  serve({ [BATCH]: answer(200, daySheet({ logs: [dayLog('w2', 'e1', '0.5')] })) })
  click('Salvar o dia')
  await screen.findByText('Salvo às 16:42')
  expect(await requests(BATCH)).toEqual([
    {
      project_id: 'o1',
      work_date: '2026-12-30',
      logs: [
        { worker_id: 'w1', stage_id: 'e1', day_fraction: '0' },
        { worker_id: 'w2', stage_id: 'e1', day_fraction: '0.5' },
      ],
    },
  ])
})

test('a tape pulled again while saving is not taken as saved', async () => {
  const slow = held()
  start({ [PROGRESS]: slow.reply })
  await screen.findByText('Nada marcado ainda')
  const tape = within(stageOf('Alvenaria')).getByRole('slider')
  fireEvent.change(tape, { target: { value: '45' } })
  click('Salvar o dia')
  await screen.findByRole('button', { name: 'Salvando…' })

  fireEvent.change(tape, { target: { value: '50' } })
  const [first, ...others] = fieldProject().stages
  slow.respond(answer(200, fieldProject({ stages: [{ ...first!, progress: 45 }, ...others] })))

  await screen.findByRole('button', { name: 'Salvar o dia' })
  expect(bar()).toContain('Alvenaria em 50%')
})

test('the open sheet does not trade places when the list is loaded again', async () => {
  start()
  await screen.findByText('Nada marcado ainda')
  add('João Pereira')
  // liberaram outra obra, e ela vem antes na lista
  const newer = projectRow({ id: 'o2', name: 'Fachada do prédio' })
  serve({
    'GET /api/v1/projects': listOf([newer, projectRow()]),
    'GET /api/v1/projects/o1': answer(200, fieldProject()),
    'GET /api/v1/projects/o2': answer(200, fieldProject({ id: 'o2', name: 'Fachada do prédio' })),
    'GET /api/v1/work-logs/day': answer(200, daySheet()),
  })
  comeBack('2026-12-30T18:00')

  expect(await screen.findByRole('option', { name: 'Fachada do prédio' })).toBeTruthy()
  expect(screen.getByLabelText<HTMLSelectElement>('Obra').value).toBe('o1')
  expect(bar()).toContain('0,5 diária')
})

test('after midnight the marks stay in the day they were made', async () => {
  start()
  await screen.findByText('Nada marcado ainda')
  add('João Pereira')

  comeBack('2026-12-31T00:05')

  await screen.findByRole('heading', { name: 'Dia 30/12/2026', level: 1 })
  expect(bar()).toContain('0,5 diária')
})

test('with nothing marked, the screen follows the day', async () => {
  start()
  await screen.findByText('Nada marcado ainda')

  comeBack('2026-12-31T07:00')

  await waitFor(() =>
    expect(screen.getByLabelText<HTMLInputElement>('Dia').value).toBe('2026-12-31'),
  )
  expect(screen.getByRole('heading', { name: 'Hoje', level: 1 })).toBeTruthy()
})

test('changing the day with marks not saved asks first', async () => {
  start()
  await screen.findByText('Nada marcado ainda')
  add('João Pereira')

  fireEvent.change(screen.getByLabelText('Dia'), { target: { value: '2026-12-29' } })

  const dialog = await screen.findByRole('dialog', { name: 'Salvar antes de sair?' })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Continuar aqui' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(bar()).toContain('0,5 diária')
})

test('without projects the field knows whom to ask', async () => {
  start({ 'GET /api/v1/projects': listOf([]) })

  expect(await screen.findByText('Nenhuma obra para você ainda')).toBeTruthy()
})

test.each([
  ['switching company', 'Outra Empresa', 'POST /api/v1/me/active-organization'],
  ['signing out', 'Sair', 'POST /api/v1/auth/logout'],
])('%s with marks not saved asks first', async (_what, button, route) => {
  const two = me('field')
  two.organizations.push(company('field', 'Outra Empresa', 'other-id'))
  start({
    'GET /api/v1/me': answer(200, two),
    'POST /api/v1/me/active-organization': answer(200, two),
    'POST /api/v1/auth/logout': answer(204),
  })
  await screen.findByText('Nada marcado ainda')
  add('João Pereira')

  fireEvent.click(screen.getByText(button))

  const dialog = await screen.findByRole('dialog', { name: 'Salvar antes de sair?' })
  expect(await requests(route)).toEqual([])
  fireEvent.click(within(dialog).getByRole('button', { name: 'Sair sem salvar' }))
  await waitFor(async () => expect(await requests(route)).toHaveLength(1))
})

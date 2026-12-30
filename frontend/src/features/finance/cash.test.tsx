// @vitest-environment jsdom
// O caixa na tela: saldo de hoje, previsto e o que ficou fora da conta (RF-27; RN-37, RN-42).
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { App } from '../../app/App'
import { answer, me, requests, serve, server } from '../../test/fake-server'
import { cashFlow } from '../../test/finance'
import { click, open, prepareScreen, type } from '../../test/screen'

prepareScreen()
// o dia dos dados: o que é passado, hoje e futuro depende dele
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2027, 0, 15, 12), toFake: ['Date'] })
})

type Routes = Parameters<typeof serve>[0]

function start(routes: Routes = {}, role: Parameters<typeof me>[0] = 'owner', search = '') {
  serve({
    'GET /api/v1/me': answer(200, me(role)),
    'GET /api/v1/finance/cash-flow': answer(200, cashFlow()),
    ...routes,
  })
  open(`/financeiro/caixa${search}`)
  render(<App />)
}

const plain = (node: Element) => node.textContent!.replaceAll('\u00a0', ' ')
const asked = () =>
  server.mock.calls
    .map(([request]) => new URL((request as Request).url))
    .filter((url) => url.pathname.endsWith('cash-flow'))
    .at(-1)!.searchParams

test('the balance of today comes first, and each month says how it ends', async () => {
  start()

  expect(
    plain(await screen.findByText(/6\.433,34/, { selector: '.text-figure-1 *, .text-figure-1' })),
  ).toBe('R$ 6.433,34')
  const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1).map(plain)
  expect(rows).toHaveLength(3)
  expect(rows[0]).toContain('Janeiro de 2027')
  expect(rows[0]).toContain('+ R$ 2.733,34')
  expect(rows[0]).toContain('− R$ 1.300,00')
  expect(rows[1]).toContain('previsto')
  expect(rows[1]).toContain('R$ 9.166,67')
  expect(screen.getByRole('img').getAttribute('aria-label')).toContain('11.900,00')
})

test('without an opening the screen asks for it, and shows only movement', async () => {
  const quiet = cashFlow({ opening: null, today_balance: null })
  start({
    'GET /api/v1/finance/cash-flow': answer(200, {
      ...quiet,
      periods: quiet.periods.map((p) => ({ ...p, balance: null, projected_balance: null })),
    }),
    'PATCH /api/v1/organization/cash-opening': answer(200, {
      balance: '-250.75',
      date: '2027-01-01',
    }),
  })
  await screen.findByRole('table')
  expect(screen.queryByRole('img')).toBeNull()

  click('Informar o saldo')
  type('Quanto havia no caixa', '-250,75')
  type('No começo do dia', '2027-01-01')
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Salvar saldo' }))

  await waitFor(async () =>
    expect(await requests('PATCH /api/v1/organization/cash-opening')).toEqual([
      { balance: '-250.75', date: '2027-01-01' },
    ]),
  )
})

test('what is not in the balance is told apart', async () => {
  start({
    'GET /api/v1/finance/cash-flow': answer(
      200,
      cashFlow({
        overdue: { in: '70.00', out: '100.00' },
        canceled_projects_in: '33.00',
        unclosed_work_logs: '600.00',
      }),
    ),
  })

  const notes = plain(await screen.findByRole('region', { name: 'Fora desta conta' }))
  expect(notes).toContain('R$ 70,00 a receber que já venceram')
  expect(notes).toContain('R$ 33,00 a receber de obras canceladas')
  expect(notes).toContain('R$ 600,00 em diárias ainda não fechadas')
  expect(plain(screen.getByText(/já venceram e entram/))).toContain('R$ 100,00')
})

test('the period changes what is asked', async () => {
  start()
  await screen.findByRole('table')
  expect(asked().get('group')).toBe('month')

  fireEvent.change(screen.getByLabelText('Período'), { target: { value: 'semanas' } })

  await waitFor(() => expect(asked().get('group')).toBe('week'))
})

test('a period typed wrong in the address opens the usual one', async () => {
  start({}, 'owner', '?periodo=toString')

  await screen.findByRole('table')
  expect(asked().get('group')).toBe('month')
  expect((screen.getByLabelText('Período') as HTMLSelectElement).value).toBe('meses')
})

test('the manager has no cash screen', async () => {
  start({}, 'manager')

  expect(await screen.findByText('Você não tem acesso a esta página')).toBeTruthy()
})

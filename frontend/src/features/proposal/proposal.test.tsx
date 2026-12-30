// @vitest-environment jsdom
// A proposta do cliente: ler, aceitar, recusar e tudo que pode dar errado no caminho (RF-09, RF-10).
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import { App } from '../../app/App'
import { referenceProposal } from '../../test/budgets'
import { answer, problem, requests, serve } from '../../test/fake-server'
import { click, open, prepareScreen, type } from '../../test/screen'
import { telOf } from './ReachCompany'

prepareScreen()

const TOKEN = 'token-do-link-com-mais-de-vinte-letras'
const VIEW = 'POST /api/v1/public/budgets'
const DECIDE = 'POST /api/v1/public/budgets/decision'
type Changes = Parameters<typeof referenceProposal>[0]

async function openLink(changes: Changes = {}, routes: Parameters<typeof serve>[0] = {}) {
  serve({ [VIEW]: answer(200, referenceProposal(changes)), ...routes })
  open(`/proposta#${TOKEN}`)
  render(<App />)
  await screen.findByRole('heading', { level: 1, name: 'Reforma do apartamento 302' })
}

const signed = { situation: 'approved', decided_by_name: 'Marina Costa' } as const

test('shows the company first, the price and what is included', async () => {
  await openLink()

  expect(await requests(VIEW)).toEqual([{ token: TOKEN }])
  expect(screen.getByText('Reformas Horizonte')).toBeTruthy()
  expect(screen.getByText('R$ 8.200,00')).toBeTruthy()
  expect(screen.getByText('− R$ 66,46')).toBeTruthy()
  expect(screen.getByText('08/12/2026')).toBeTruthy()
  expect(screen.getByRole('rowheader', { name: 'Blocos de concreto' })).toBeTruthy()
  expect(document.title).toBe('Reforma do apartamento 302, Reformas Horizonte')
  expect(document.body.textContent).not.toMatch(/custo|markup|margem|lucro/i)
})

test('accepting writes the name down and says it is not a certified signature', async () => {
  await openLink(
    {},
    { [DECIDE]: answer(200, referenceProposal({ ...signed, decided_at: '2026-11-27T17:32:00Z' })) },
  )
  expect(screen.getByText(/Não é assinatura digital certificada/)).toBeTruthy()
  click('Aceitar proposta')
  expect(screen.getByText('Escreva seu nome completo.')).toBeTruthy()
  expect(document.activeElement).toBe(screen.getByLabelText('Nome completo'))

  type('Nome completo', ' Marina Costa ')
  click('Aceitar proposta')
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Registrando…' }).disabled).toBe(
    true,
  )

  const result = await screen.findByText(/^Aceita em/)
  expect(result.closest('.signed')!.classList.contains('is-signing')).toBe(true)
  expect(document.activeElement).toBe(result.closest('.signed'))
  expect(await requests(DECIDE)).toEqual([
    { token: TOKEN, decision: 'approved', name: 'Marina Costa', note: null, revision: 1 },
  ])
  expect(screen.queryByRole('button', { name: 'Aceitar proposta' })).toBeNull()
})

test('opening again an accepted proposal shows it without the moment', async () => {
  await openLink({ ...signed, decided_at: '2026-11-27T17:32:00Z' })

  const box = screen.getByText(/^Aceita em 27\/11\/2026/).closest('.signed')!
  expect(box.classList.contains('is-signing')).toBe(false)
  expect(document.body.dataset.decided).toBe('approved')
})

test('refusing asks first, and the reason is optional', async () => {
  await openLink(
    {},
    {
      [DECIDE]: answer(
        200,
        referenceProposal({
          situation: 'rejected',
          decided_by_name: 'Marina Costa',
          decided_at: '2026-11-27T17:32:00Z',
        }),
      ),
    },
  )
  type('Nome completo', 'Marina Costa')
  click('Recusar proposta')

  const dialog = screen.getByRole('dialog', { name: 'Recusar a proposta?' })
  expect(within(dialog).getByLabelText<HTMLInputElement>('Nome completo').value).toBe(
    'Marina Costa',
  )
  fireEvent.change(within(dialog).getByLabelText('Motivo (opcional)'), {
    target: { value: 'Ficou caro' },
  })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Recusar proposta' }))

  expect(await screen.findByText(/^Recusada em/)).toBeTruthy()
  expect(await requests(DECIDE)).toMatchObject([{ decision: 'rejected', note: 'Ficou caro' }])
})

test('a failure keeps the name, and trying again works', async () => {
  await openLink({}, { [DECIDE]: () => Promise.reject(new TypeError()) as never })
  type('Nome completo', 'Marina Costa')

  click('Aceitar proposta')

  expect((await screen.findByRole('alert')).textContent).toContain('Seu nome continua aqui')
  expect(screen.getByLabelText<HTMLInputElement>('Nome completo').value).toBe('Marina Costa')
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Aceitar proposta' }).disabled).toBe(
    false,
  )
})

test('when the first answer got lost, the second shows what was registered', async () => {
  await openLink({}, { [DECIDE]: problem(409, 'budget_decided') })
  type('Nome completo', 'Marina Costa')
  serve({
    [VIEW]: answer(200, referenceProposal({ ...signed, decided_at: '2026-11-27T17:32:00Z' })),
    [DECIDE]: problem(409, 'budget_decided'),
  })

  click('Aceitar proposta')

  expect(await screen.findByText(/^Aceita em/)).toBeTruthy()
})

test('a suppression that no longer fits the contract says so, and whom to ask', async () => {
  await openLink({ kind: 'suppression' }, { [DECIDE]: problem(409, 'suppression_exceeds') })
  type('Nome completo', 'Marina Costa')

  click('Aceitar supressão')

  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toContain('Ela tira mais do que ainda está contratado.')
  expect(alert.textContent).toContain('Peça uma versão nova para a')
  expect(screen.getByLabelText<HTMLInputElement>('Nome completo').value).toBe('Marina Costa')
})

test.each([
  ['expired', 'Esta proposta venceu em 08/12/2026', 'Peça uma versão nova:'],
  ['superseded', 'Existe uma versão mais nova desta proposta', 'Peça o link novo'],
] as const)(
  'a proposal that is %s explains why and who to call',
  async (situation, title, lead) => {
    await openLink({ situation })

    const box = screen.getByRole('heading', { name: title }).closest('.closed')! as HTMLElement
    expect(box.textContent).toContain(lead)
    expect(within(box).getByRole('link', { name: '(11) 0000-0000' }).getAttribute('href')).toBe(
      'tel:+551100000000',
    )
    expect(screen.queryByRole('button', { name: 'Aceitar proposta' })).toBeNull()
  },
)

test('a wrong link says what to do, without a code', async () => {
  serve({ [VIEW]: problem(404, 'invalid_token') })
  open('/proposta#errado')

  render(<App />)

  expect(await screen.findByText('Não encontramos esta proposta')).toBeTruthy()
  expect(screen.getByText(/Peça para a empresa mandar de novo/)).toBeTruthy()
})

test('a server that is down can be tried again', async () => {
  serve({ [VIEW]: problem(503, 'unavailable') })
  open(`/proposta#${TOKEN}`)
  render(<App />)
  await screen.findByRole('alert')
  serve({ [VIEW]: answer(200, referenceProposal()) })

  click('Tentar de novo')

  expect(await screen.findByText('R$ 8.200,00')).toBeTruthy()
})

test('printing opens every stage and closes them again', async () => {
  await openLink()
  const second = screen.getByText('Revestimento').closest('details')!
  expect(second.open).toBe(false)

  fireEvent(window, new Event('beforeprint'))
  expect(second.open).toBe(true)
  fireEvent(window, new Event('afterprint'))

  await waitFor(() => expect(second.open).toBe(false))
})

test('a company without contact does not leave a hole in the sentence', async () => {
  await openLink({ company: { name: 'Reformas Horizonte', phone: null, email: null } })

  expect(screen.getByText(/por onde vocês já conversam/)).toBeTruthy()
})

test.each([
  ['(11) 90000-0000', '+5511900000000'],
  ['+55 11 90000-0000', '+5511900000000'],
  ['5511900000000', '+5511900000000'],
])('dials %s', (phone, expected) => {
  expect(telOf(phone)).toBe(expected)
})

// @vitest-environment jsdom
// O orçamento enviado, do lado da equipe: link, e-mail, resposta e aviso que falhou (RF-24, RF-37).
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { App } from '../../app/App'
import { referenceBudget } from '../../test/budgets'
import { answer, listOf, me, problem, requests, serve } from '../../test/fake-server'
import { click, open, prepareScreen } from '../../test/screen'

prepareScreen()

const LINK = 'http://localhost/proposta#token-do-link'
const sentBudget = (changes: Parameters<typeof referenceBudget>[0] = {}) =>
  referenceBudget({ status: 'sent', sent_at: '2026-12-30T12:00:00Z', ...changes })

async function openSent(budget = sentBudget(), routes: Parameters<typeof serve>[0] = {}) {
  serve({
    'GET /api/v1/me': answer(200, me('manager')),
    'GET /api/v1/budgets/b1': answer(200, budget),
    'GET /api/v1/budgets/b1/share-link': answer(200, { url: LINK }),
    'GET /api/v1/budgets': listOf([]),
    ...routes,
  })
  open('/orcamentos/b1')
  render(<App />)
  await screen.findByRole('heading', { name: budget.title, level: 1 })
}

test('the link is copied in one click', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
  await openSent()
  await waitFor(() =>
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Copiar link da proposta' }).disabled,
    ).toBe(false),
  )

  click('Copiar link da proposta')

  expect(await screen.findByRole('button', { name: 'Link copiado' })).toBeTruthy()
  expect(writeText).toHaveBeenCalledWith(LINK)
  expect(screen.getByRole('link', { name: 'Ver como o cliente vê' }).getAttribute('href')).toBe(
    LINK,
  )
})

test('where the browser forbids copying, the link shows up to be copied by hand', async () => {
  vi.stubGlobal('navigator', {
    ...navigator,
    clipboard: { writeText: vi.fn().mockRejectedValue(new Error('negado')) },
  })
  await openSent()
  await screen.findByRole('link', { name: 'Ver como o cliente vê' })

  click('Copiar link da proposta')

  expect((await screen.findByLabelText<HTMLInputElement>('Link da proposta')).value).toBe(LINK)
})

test('the e-mail is confirmed only when it really went out', async () => {
  await openSent(undefined, { 'POST /api/v1/budgets/b1/send-email': answer(202) })
  serve({
    'GET /api/v1/me': answer(200, me('manager')),
    'POST /api/v1/budgets/b1/send-email': answer(202),
    'GET /api/v1/budgets/b1/share-link': answer(200, { url: LINK }),
    'GET /api/v1/budgets/b1': answer(200, sentBudget({ email_sent_at: '2026-12-30T12:05:00Z' })),
  })

  click('Mandar por e-mail')

  expect(await screen.findByText('Proposta enviada para marina@exemplo.com.')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Mandar por e-mail de novo' })).toBeTruthy()
})

test('an e-mail that is refused says why and leaves the link', async () => {
  await openSent(undefined, {
    'POST /api/v1/budgets/b1/send-email': problem(429, 'email_quota'),
  })

  click('Mandar por e-mail')

  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toContain('O e-mail não saiu.')
  expect(alert.textContent).toContain('máximo de e-mails de hoje')
})

test('a client without e-mail gets the link only', async () => {
  await openSent(sentBudget({ client: { id: 'c1', name: 'Marina Costa', email: null } }))

  expect(screen.queryByRole('button', { name: 'Mandar por e-mail' })).toBeNull()
  expect(screen.getByRole('link', { name: 'Cadastrar e-mail' }).getAttribute('href')).toBe(
    '/clientes/c1/editar',
  )
})

test('an answer that came by phone is registered by the team', async () => {
  const decision = {
    name: 'Marina Costa',
    at: '2026-12-30T13:00:00Z',
    via: 'internal' as const,
    note: 'Por telefone',
    notified: null,
  }
  await openSent(undefined, {
    'POST /api/v1/budgets/b1/decision': answer(200, sentBudget({ status: 'approved', decision })),
  })
  click('Registrar resposta')
  const dialog = screen.getByRole('dialog', { name: 'Registrar a resposta do cliente' })
  fireEvent.change(within(dialog).getByLabelText('Observação (opcional)'), {
    target: { value: 'Por telefone' },
  })

  fireEvent.click(within(dialog).getByRole('button', { name: 'Registrar resposta' }))

  expect(await screen.findByText('Registrada pela equipe')).toBeTruthy()
  expect(await requests('POST /api/v1/budgets/b1/decision')).toEqual([
    { decision: 'approved', name: 'Marina Costa', note: 'Por telefone' },
  ])
  expect(screen.queryByRole('button', { name: 'Copiar link da proposta' })).toBeNull()
})

test('a notice that failed is told, and can be sent again (RF-37)', async () => {
  const decision = {
    name: 'Marina Costa',
    at: '2026-12-30T13:00:00Z',
    via: 'public_link' as const,
    note: null,
    notified: false,
  }
  await openSent(sentBudget({ status: 'approved', decision }))
  expect(screen.getByRole('alert').textContent).toContain('não saiu por e-mail')
  serve({
    'GET /api/v1/me': answer(200, me('manager')),
    'POST /api/v1/budgets/b1/notify-decision': answer(202),
    'GET /api/v1/budgets/b1/share-link': answer(200, { url: LINK }),
    'GET /api/v1/budgets/b1': answer(
      200,
      sentBudget({ status: 'approved', decision: { ...decision, notified: true } }),
    ),
  })

  click('Enviar o aviso de novo')

  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
})

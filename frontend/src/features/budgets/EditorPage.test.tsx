// @vitest-environment jsdom
// O editor: prévia, salvar, conflito, falha, envio e sair sem perder nada (RF-06, RF-08, RNF-12).
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import { App } from '../../app/App'
import { referenceBudget } from '../../test/budgets'
import { answer, listOf, me, problem, requests, serve } from '../../test/fake-server'
import { click, open, prepareScreen, type } from '../../test/screen'

prepareScreen()

const PUT = 'PUT /api/v1/budgets/b1'
type Budget = ReturnType<typeof referenceBudget>

async function openEditor(
  budget: Budget = referenceBudget(),
  routes: Parameters<typeof serve>[0] = {},
) {
  serve({
    'GET /api/v1/me': answer(200, me('owner')),
    'GET /api/v1/budgets/b1': answer(200, budget),
    'GET /api/v1/budgets': listOf([]),
    'GET /api/v1/clients': listOf([]),
    ...routes,
  })
  open('/orcamentos/b1')
  render(<App />)
  await screen.findByRole('heading', { name: budget.title, level: 1 })
}

const value = (term: string) =>
  screen.getByText(term, { selector: 'dt' }).parentElement!.querySelector('dd')!.textContent
const row = (name: string | RegExp) => screen.getByRole('button', { name })

test('shows the money first, and the stages with what each one costs', async () => {
  await openEditor()

  expect(value('Total para o cliente')).toBe('R$\u00a08.200,00')
  expect(value('Lucro previsto')).toBe('R$\u00a02.000,00')
  expect(value('Margem efetiva')).toBe('24,39%')
  expect(screen.getByLabelText<HTMLInputElement>('Margem desejada').value).toBe('25,00')
  expect(screen.getByLabelText<HTMLInputElement>('Markup').value).toBe('33,33')
  expect(screen.getByText('Alvenaria').closest('details')!.open).toBe(true)
  expect(screen.getByText('Revestimento').closest('details')!.open).toBe(false)
  expect(row(/Blocos de concreto/).textContent).toContain('1.599,96')
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Salvar' }).disabled).toBe(true)
})

test('changing the margin rewrites the markup and the price (RF-23)', async () => {
  await openEditor()

  type('Margem desejada', '20')

  expect(screen.getByLabelText<HTMLInputElement>('Markup').value).toBe('25,00')
  expect(value('Total para o cliente')).toBe('R$\u00a07.683,54')
  expect(screen.getByText('Alterações não salvas')).toBeTruthy()
  type('Margem desejada', '95')
  expect(screen.getByText('A margem vai até 90,90%.')).toBeTruthy()
  expect(value('Total para o cliente')).toBe('R$\u00a07.683,54') // o recusado não muda a conta
  type('Desconto', '99999')
  expect(screen.getByText('O desconto não pode passar da soma dos preços.')).toBeTruthy()
})

test('an item is edited beside the list, and Enter adds the next one', async () => {
  await openEditor()

  fireEvent.click(row(/Pedreiro/))
  const drawer = screen.getByRole('dialog', { name: 'Pedreiro' })
  expect(within(drawer).getByText('Alvenaria, item 2 de 2')).toBeTruthy()
  type('Quantidade', '12')
  expect(within(drawer).getByText('R$ 2.400,00')).toBeTruthy()

  fireEvent.submit(screen.getByLabelText('Quantidade'))

  const next = screen.getByRole('dialog', { name: 'Item novo' })
  expect(within(next).getByText('Alvenaria, item 3 de 3')).toBeTruthy()
  expect(document.activeElement).toBe(screen.getByLabelText('Descrição'))
})

test('saving sends the whole draft and unlocks nothing until it answers', async () => {
  const saved = referenceBudget({
    lock_version: 3,
    updated_at: new Date(2026, 11, 30, 9, 41).toISOString(),
  })
  await openEditor(undefined, { [PUT]: answer(200, saved) })
  fireEvent.click(row(/Blocos de concreto/))
  type('Descrição', 'Blocos e cimento')

  click('Salvar')

  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Salvando…' }).disabled).toBe(true)
  expect(await screen.findByText('Salvo às 09:41')).toBeTruthy()
  const [body] = (await requests(PUT)) as [{ lock_version: number; stages: Budget['stages'] }]
  expect(body.lock_version).toBe(2)
  expect(body.stages[0]!.items[0]!.description).toBe('Blocos e cimento')
  // a próxima gravação já parte da versão nova
  type('Descrição', 'Blocos, cimento e areia')
  click('Salvar')
  await waitFor(async () => expect(await requests(PUT)).toHaveLength(2))
  expect(((await requests(PUT))[1] as typeof body).lock_version).toBe(3)
})

test('when the network fails, what was typed stays', async () => {
  await openEditor(undefined, { [PUT]: () => Promise.reject(new TypeError()) as never })
  type('Desconto', '100')
  fireEvent.blur(screen.getByLabelText('Desconto'))

  click('Salvar')

  expect((await screen.findByRole('alert')).textContent).toContain(
    'O que você digitou continua aqui',
  )
  expect(screen.getByLabelText<HTMLInputElement>('Desconto').value).toBe('100,00')
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Salvar' }).disabled).toBe(false)
})

test('someone who saved first is never overwritten', async () => {
  const theirs = referenceBudget({
    lock_version: 9,
    title: 'Título do gestor',
    updated_by_name: 'Ana Prado',
    price_total: '9000.00',
  })
  await openEditor(undefined, { [PUT]: problem(409, 'stale_version') })
  type('Desconto', '100')
  serve({
    'GET /api/v1/me': answer(200, me('owner')),
    'GET /api/v1/budgets/b1': answer(200, theirs),
    [PUT]: problem(409, 'stale_version'),
  })

  click('Salvar')

  const dialog = await screen.findByRole('dialog', { name: 'Ana Prado salvou antes de você' })
  expect(dialog.textContent).toContain('R$\u00a09.000,00')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Carregar a versão nova' }))
  expect(await screen.findByRole('heading', { name: 'Título do gestor' })).toBeTruthy()
  expect(screen.getByLabelText<HTMLInputElement>('Desconto').value).toBe('66,46')
})

test('a number that makes no sense is not sent, and its item opens', async () => {
  await openEditor()
  fireEvent.click(row(/Porcelanato/))
  type('Quantidade', '0')
  click('Fechar')

  click('Salvar')

  expect((await screen.findByRole('alert')).textContent).toContain('Há item com quantidade')
  expect(screen.getByRole('dialog', { name: 'Porcelanato' })).toBeTruthy()
  expect(await requests(PUT)).toHaveLength(0)
})

test('says everything that is missing before sending', async () => {
  await openEditor(referenceBudget({ stages: [], valid_until: null, discount_amount: '0.00' }))
  expect(screen.getByText('Comece pela primeira etapa')).toBeTruthy()

  click('Enviar proposta')

  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toContain('Coloque ao menos um item.')
  expect(alert.textContent).toContain('Escolha uma validade de hoje em diante.')
})

test('sending asks first, saves what is pending and freezes the budget', async () => {
  const sent = referenceBudget({
    status: 'sent',
    lock_version: 4,
    sent_at: '2026-12-30T12:00:00Z',
    revisions: [{ id: 'b1', revision: 1, status: 'sent' }],
  })
  await openEditor(undefined, {
    [PUT]: answer(200, referenceBudget({ lock_version: 3 })),
    'POST /api/v1/budgets/b1/send': answer(200, sent),
    'GET /api/v1/budgets/b1/share-link': answer(200, { url: 'http://localhost/proposta#t' }),
  })
  type('Desconto', '66,46')
  type('Margem desejada', '26')

  click('Enviar proposta')
  const dialog = await screen.findByRole('dialog', { name: 'Enviar a proposta para Marina Costa?' })
  fireEvent.click(within(dialog).getByLabelText(/Mandar agora por e-mail/))
  fireEvent.click(within(dialog).getByRole('button', { name: 'Enviar proposta' }))

  expect(await screen.findByText(/esperando a resposta de Marina Costa/)).toBeTruthy()
  expect(await requests(PUT)).toHaveLength(1)
  expect(await requests('POST /api/v1/budgets/b1/send')).toEqual([{ lock_version: 3 }])
  expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Criar revisão' })).toBeTruthy()
  expect(screen.getByLabelText<HTMLInputElement>('Margem desejada').disabled).toBe(true)
  expect(row(/Blocos de concreto/).hasAttribute('disabled')).toBe(true)
})

test('a dialog that is still leaving does not close the next one', async () => {
  let finish = () => {}
  HTMLDialogElement.prototype.getAnimations = () => [
    { finished: new Promise<void>((resolve) => (finish = resolve)) } as unknown as Animation,
  ]
  await openEditor()
  click('Dados da proposta')
  click('Usar estes dados')

  click('Enviar proposta')
  await act(async () => {
    finish()
    await Promise.resolve()
  })

  expect(
    await screen.findByRole('dialog', { name: 'Enviar a proposta para Marina Costa?' }),
  ).toBeTruthy()
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'getAnimations')
})

test('a removed item can come back', async () => {
  await openEditor()
  fireEvent.click(row(/Blocos de concreto/))
  click('Excluir item')
  expect(screen.queryByRole('button', { name: /Blocos de concreto/ })).toBeNull()

  fireEvent.click(
    within(screen.getByText(/saiu do orçamento/).parentElement!).getByText('Desfazer'),
  )

  expect(row(/Blocos de concreto/)).toBeTruthy()
})

test('leaving with something unsaved asks first', async () => {
  await openEditor(undefined, { [PUT]: answer(200, referenceBudget({ lock_version: 3 })) })
  type('Desconto', '10')

  fireEvent.click(screen.getAllByRole('link', { name: 'Orçamentos' })[0]!)
  const dialog = await screen.findByRole('dialog', { name: 'Salvar antes de sair?' })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Continuar aqui' }))
  await act(async () => {})
  expect(screen.getByLabelText<HTMLInputElement>('Desconto').value).toBe('10')

  fireEvent.click(screen.getAllByRole('link', { name: 'Orçamentos' })[0]!)
  click('Salvar e sair')

  expect(await screen.findByRole('heading', { name: 'Orçamentos', level: 1 })).toBeTruthy()
  expect(await requests(PUT)).toHaveLength(1)
})

test('revisions are one click away, and history says it is history', async () => {
  await openEditor(
    referenceBudget({
      status: 'superseded',
      sent_at: '2026-12-01T12:00:00Z',
      revisions: [
        { id: 'b2', revision: 2, status: 'draft' },
        { id: 'b1', revision: 1, status: 'superseded' },
      ],
    }),
  )

  expect(screen.getByRole('link', { name: 'Abrir a revisão 2' }).getAttribute('href')).toBe(
    '/orcamentos/b2',
  )
  expect(screen.getByText(/Fica aqui como histórico/)).toBeTruthy()
})

test('the field role does not reach budgets', async () => {
  serve({ 'GET /api/v1/me': answer(200, me('field')) })
  open('/orcamentos/b1')

  render(<App />)

  expect(await screen.findByRole('heading', { name: 'Sem acesso' })).toBeTruthy()
  expect(await requests('GET /api/v1/budgets/b1')).toHaveLength(0)
})

test('changing the client saves first, so the send dialog shows the right e-mail', async () => {
  const paulo = { id: 'c2', name: 'Paulo Lima', email: 'paulo@exemplo.com' }
  await openEditor(undefined, {
    [PUT]: answer(200, referenceBudget({ lock_version: 3, client: paulo })),
    'GET /api/v1/clients': listOf([paulo]),
  })
  click('Dados da proposta')
  click('Trocar')
  fireEvent.click(await screen.findByRole('button', { name: 'Paulo Lima' }))
  click('Usar estes dados')

  click('Enviar proposta')

  const dialog = await screen.findByRole('dialog', { name: 'Enviar a proposta para Paulo Lima?' })
  expect(dialog.textContent).toContain('paulo@exemplo.com')
  expect(dialog.textContent).not.toContain('marina@exemplo.com')
  expect(await requests(PUT)).toHaveLength(1)
})

test('deleting a changed draft does not ask to save it', async () => {
  await openEditor(undefined, { 'DELETE /api/v1/budgets/b1': answer(204) })
  type('Desconto', '10')

  click('Excluir rascunho')
  const dialog = await screen.findByRole('dialog', { name: 'Excluir este rascunho?' })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Excluir rascunho' }))

  await waitFor(() => expect(window.location.pathname).toBe('/orcamentos'))
  expect(screen.queryByRole('dialog', { name: 'Salvar antes de sair?' })).toBeNull()
})

// O rascunho na tela: a prévia, os limites e o corpo que vai para o servidor (RF-06, RF-23).
import { expect, test } from 'vitest'
import { reais } from '../../lib/money'
import { referenceBudget } from '../../test/budgets'
import { bodyOf, calculate, change, draftOf, missing, type Draft } from './draft'

const reference = () => draftOf(referenceBudget())
const run = (draft: Draft, ...actions: Parameters<typeof change>[1][]) =>
  actions.reduce(change, draft)

test('the preview matches what the server calculated', () => {
  const budget = referenceBudget()

  const totals = calculate(draftOf(budget))

  expect(reais(totals.cost)).toBe(reais(budget.cost_total))
  expect(reais(totals.total)).toBe(reais(budget.price_total))
  expect(reais(totals.profit)).toBe('R$\u00a02.000,00')
  expect(totals.margin).toBe(2_439n)
  for (const stage of budget.stages) {
    expect(reais(totals.stages.get(stage.id)!.price)).toBe(reais(stage.price))
  }
})

test('margin and markup rewrite each other (RN-28)', () => {
  expect(run(reference(), { type: 'margin', value: 2_000n }).markup).toBe(2_500n)
  expect(run(reference(), { type: 'markup', value: 3_000n }).margin).toBe(2_308n)
  expect(run(reference(), { type: 'margin', value: 9_999n }).margin).toBe(9_090n)
})

test('the body has the lines as text and no total', () => {
  const body = bodyOf(reference(), 7)

  expect(body.lock_version).toBe(7)
  expect(body.markup_percent).toBe('33.33')
  expect(body.discount_amount).toBe('66.46')
  expect(body.stages[0]!.items[0]).toEqual({
    id: 'l1',
    category: 'material',
    description: 'Blocos de concreto',
    unit: 'un',
    quantity: '100.0000',
    unit_cost: '12.00',
  })
  expect(JSON.stringify(body)).not.toMatch(/total|line_/)
})

test('a line that is not a number is marked and does not count', () => {
  const draft = run(reference(), { type: 'item.change', id: 'l1', changes: { quantity: 'dez' } })

  const totals = calculate(draft)

  expect(totals.lines.get('l1')!.problem).toBe('Confira a quantidade')
  expect(totals.invalid).toBe('l1')
  expect(reais(totals.cost)).toBe('R$\u00a05.000,00')
})

test('items go in after the current one, and come back to their place', () => {
  const added = run(reference(), { type: 'item.add', stage: 's1', id: 'new', after: 'l1' })
  expect(added.stages[0]!.items.map((line) => line.id)).toEqual(['l1', 'new', 'l2'])

  const line = added.stages[0]!.items[0]!
  const removed = run(added, { type: 'item.remove', id: 'l1' })
  expect(removed.stages[0]!.items.map((item) => item.id)).toEqual(['new', 'l2'])
  const back = run(removed, { type: 'item.insert', stage: 's1', index: 0, line })
  expect(back.stages[0]!.items.map((item) => item.id)).toEqual(['l1', 'new', 'l2'])
})

test('an unchanged draft is the same object, so it needs no saving', () => {
  const draft = reference()

  expect(run(draft, { type: 'item.remove', id: 'nobody' })).toBe(draft)
  expect(run(draft, { type: 'discount', value: draft.discount })).toBe(draft)
})

test('says everything that is missing to send (RN-05)', () => {
  const today = '2026-12-29'
  const say = (draft: Draft) => missing(draft, calculate(draft), today)

  expect(say(reference())).toEqual([])
  expect(say({ ...reference(), stages: [] })).toEqual(['Coloque ao menos um item.'])
  expect(say({ ...reference(), validUntil: '2026-12-28' })).toEqual([
    'Escolha uma validade de hoje em diante.',
  ])
  const unfinished = run(
    reference(),
    { type: 'item.change', id: 'l1', changes: { description: ' ' } },
    { type: 'stage.name', id: 's2', name: '' },
  )
  expect(say(unfinished)).toEqual(['Dê um nome a cada etapa.', 'Há item sem descrição.'])
  expect(say(run(reference(), { type: 'discount', value: 826_646n }))).toEqual([
    'O total precisa ser maior que zero.',
  ])
})

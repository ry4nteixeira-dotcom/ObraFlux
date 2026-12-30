/**
 * O rascunho enquanto está na tela: o que foi digitado fica como texto, e as contas saem dele em
 * centavos inteiros. É só a prévia: ao salvar, quem calcula é o servidor (RF-06).
 */
import type { components } from '../../lib/api/schema'
import {
  fromText,
  LIMIT,
  lineCost,
  linePrice,
  marginFromMarkup,
  marginOf,
  markupFromMargin,
  MAX_MARGIN,
  parseTyped,
  quantity,
  show,
  toText,
} from '../../lib/money'

export type Budget = components['schemas']['BudgetOut']
type Body = components['schemas']['BudgetIn']
export type Category = components['schemas']['ItemIn']['category']

export const CATEGORIES: Record<Category, string> = {
  material: 'Material',
  labor: 'Mão de obra',
  equipment: 'Equipamento',
  subcontract: 'Terceirizado',
  other: 'Outro',
}

export type Line = {
  id: string
  category: Category
  description: string
  unit: string
  quantity: string
  cost: string
}
/** `target`: a etapa da obra que uma supressão encolhe (RN-45). */
export type Stage = { id: string; name: string; target: string | null; items: Line[] }
export type Draft = {
  kind: Budget['kind']
  client: { id: string; name: string }
  title: string
  validUntil: string
  terms: string
  margin: bigint
  markup: bigint
  discount: bigint
  stages: Stage[]
}

export function draftOf(budget: Budget): Draft {
  return {
    kind: budget.kind,
    client: { id: budget.client.id, name: budget.client.name },
    title: budget.title,
    validUntil: budget.valid_until ?? '',
    terms: budget.terms ?? '',
    margin: fromText(budget.margin_percent, 2),
    markup: fromText(budget.markup_percent, 2),
    discount: fromText(budget.discount_amount, 2),
    stages: budget.stages.map((stage) => ({
      id: stage.id,
      name: stage.name,
      target: stage.target_stage_id,
      items: stage.items.map((line) => ({
        id: line.id,
        category: line.category,
        description: line.description,
        unit: line.unit,
        quantity: quantity(line.quantity),
        cost: show(fromText(line.unit_cost, 2)),
      })),
    })),
  }
}

// ---- mudanças ----

type Data = Pick<Draft, 'client' | 'title' | 'validUntil' | 'terms'>
type Change =
  | { type: 'load'; draft: Draft }
  | { type: 'data'; data: Data }
  | { type: 'margin' | 'markup' | 'discount'; value: bigint }
  | { type: 'stage.add'; id: string }
  | { type: 'stage.name'; id: string; name: string }
  | { type: 'stage.target'; id: string; target: string; name: string }
  | { type: 'stage.remove'; id: string }
  | { type: 'stage.insert'; index: number; stage: Stage }
  | { type: 'item.add'; stage: string; id: string; after?: string }
  | { type: 'item.change'; id: string; changes: Partial<Omit<Line, 'id'>> }
  | { type: 'item.remove'; id: string }
  | { type: 'item.insert'; stage: string; index: number; line: Line }

const blank = (id: string): Line => ({
  id,
  category: 'material',
  description: '',
  unit: 'un',
  quantity: '1',
  cost: '0,00',
})

const insert = <T>(list: T[], index: number, item: T) => [
  ...list.slice(0, index),
  item,
  ...list.slice(index),
]

/** Muda só o que muda: quem não mudou continua o mesmo objeto, e a tela não redesenha à toa. */
function inStage(draft: Draft, owns: (stage: Stage) => boolean, edit: (stage: Stage) => Stage) {
  const index = draft.stages.findIndex(owns)
  if (index < 0) return draft
  const stages = [...draft.stages]
  stages[index] = edit(stages[index]!)
  return { ...draft, stages }
}

const has = (id: string) => (stage: Stage) => stage.items.some((line) => line.id === id)

export function change(draft: Draft, action: Change): Draft {
  switch (action.type) {
    case 'load':
      return action.draft
    case 'data':
      return { ...draft, ...action.data }
    case 'margin': {
      const margin = action.value > MAX_MARGIN ? MAX_MARGIN : action.value
      if (margin === draft.margin) return draft
      return { ...draft, margin, markup: markupFromMargin(margin) }
    }
    case 'markup':
      if (action.value === draft.markup) return draft
      return { ...draft, markup: action.value, margin: marginFromMarkup(action.value) }
    case 'discount':
      return action.value === draft.discount ? draft : { ...draft, discount: action.value }
    case 'stage.add':
      return {
        ...draft,
        stages: [...draft.stages, { id: action.id, name: '', target: null, items: [] }],
      }
    case 'stage.name':
      return inStage(
        draft,
        (stage) => stage.id === action.id,
        (stage) => ({ ...stage, name: action.name }),
      )
    case 'stage.target':
      // o cliente lê o nome que a etapa tem na obra
      return inStage(
        draft,
        (stage) => stage.id === action.id,
        (stage) => ({ ...stage, target: action.target, name: action.name }),
      )
    case 'stage.remove':
      return { ...draft, stages: draft.stages.filter((stage) => stage.id !== action.id) }
    case 'stage.insert':
      return { ...draft, stages: insert(draft.stages, action.index, action.stage) }
    case 'item.add':
      return inStage(
        draft,
        (stage) => stage.id === action.stage,
        (stage) => {
          const place = stage.items.findIndex((line) => line.id === action.after)
          const index = place < 0 ? stage.items.length : place + 1
          return { ...stage, items: insert(stage.items, index, blank(action.id)) }
        },
      )
    case 'item.change':
      return inStage(draft, has(action.id), (stage) => ({
        ...stage,
        items: stage.items.map((line) =>
          line.id === action.id ? { ...line, ...action.changes } : line,
        ),
      }))
    case 'item.remove':
      return inStage(draft, has(action.id), (stage) => ({
        ...stage,
        items: stage.items.filter((line) => line.id !== action.id),
      }))
    case 'item.insert':
      return inStage(
        draft,
        (stage) => stage.id === action.stage,
        (stage) => ({ ...stage, items: insert(stage.items, action.index, action.line) }),
      )
  }
}

// ---- contas ----

type Sum = { cost: bigint; price: bigint }
export type Totals = Sum & {
  lines: Map<string, Sum & { problem: string }>
  stages: Map<string, Sum>
  sum: bigint
  total: bigint
  profit: bigint
  margin: bigint | null
  /** O primeiro item com número que não se entende: sem corrigir, não dá para salvar. */
  invalid: string | null
}

export const readQuantity = (typed: string) => {
  const value = parseTyped(typed, 4)
  return value && value <= 10_000_000_000n ? value : null
}
export const readCost = (typed: string) => {
  const value = parseTyped(typed, 2)
  return value === null || value > LIMIT ? null : value
}

export function calculate(draft: Draft): Totals {
  const lines: Totals['lines'] = new Map()
  const stages: Totals['stages'] = new Map()
  let cost = 0n
  let sum = 0n
  let invalid: string | null = null
  for (const stage of draft.stages) {
    const own = { cost: 0n, price: 0n }
    for (const line of stage.items) {
      const amount = readQuantity(line.quantity)
      const unit = readCost(line.cost)
      const wrong = !amount ? 'Confira a quantidade' : unit === null ? 'Confira o custo' : ''
      const lineTotal = lineCost(amount ?? 0n, unit ?? 0n)
      const price = linePrice(lineTotal, draft.markup)
      if (wrong) invalid ??= line.id
      const problem = wrong || (line.description.trim() ? '' : 'Falta a descrição')
      lines.set(line.id, { cost: lineTotal, price, problem })
      own.cost += lineTotal
      own.price += price
    }
    stages.set(stage.id, own)
    cost += own.cost
    sum += own.price
  }
  const total = sum - draft.discount
  return {
    lines,
    stages,
    cost,
    price: sum,
    sum,
    total,
    profit: total - cost,
    margin: total > 0n ? marginOf(total, cost) : null,
    invalid,
  }
}

export function missing(draft: Draft, totals: Totals, today: string): string[] {
  const items = draft.stages.flatMap((stage) => stage.items)
  return [
    items.length === 0 && 'Coloque ao menos um item.',
    draft.kind === 'suppression'
      ? draft.stages.some((stage) => !stage.target) &&
        'Escolha de qual etapa da obra sai cada item.'
      : draft.stages.some((stage) => !stage.name.trim()) && 'Dê um nome a cada etapa.',
    items.some((line) => !line.description.trim()) && 'Há item sem descrição.',
    totals.invalid && 'Há item com quantidade ou custo que não se entende.',
    items.length > 0 && totals.total <= 0n && 'O total precisa ser maior que zero.',
    (totals.total > LIMIT || totals.cost > LIMIT) && 'O total passa de R$ 999.999.999,99.',
    (!draft.validUntil || draft.validUntil < today) && 'Escolha uma validade de hoje em diante.',
  ].filter((text) => typeof text === 'string')
}

export function bodyOf(draft: Draft, lock_version: number): Body {
  return {
    lock_version,
    client_id: draft.client.id,
    title: draft.title,
    markup_percent: toText(draft.markup, 2),
    discount_amount: toText(draft.discount, 2),
    valid_until: draft.validUntil || null,
    terms: draft.terms.trim() || null,
    stages: draft.stages.map((stage) => ({
      id: stage.id,
      name: stage.name,
      target_stage_id: stage.target,
      items: stage.items.map((line) => ({
        id: line.id,
        category: line.category,
        description: line.description,
        unit: line.unit,
        quantity: toText(readQuantity(line.quantity) ?? 0n, 4),
        unit_cost: toText(readCost(line.cost) ?? 0n, 2),
      })),
    })),
  }
}

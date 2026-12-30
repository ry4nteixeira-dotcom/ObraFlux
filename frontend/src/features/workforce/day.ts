/**
 * O dia enquanto está na tela: o que o servidor tem, mais o que foi marcado e ainda não foi salvo.
 * As diárias andam de meia em meia, então as contas são em metades, sem vírgula.
 */
import type { DaySheet, Fraction } from './api'

export const LIMIT = 3 // uma diária e meia, em metades (RN-20)
export const NAMES = ['0', '½', '1', '1½']
export const SAID = ['não trabalhou', 'meia diária', 'uma diária', 'uma diária e meia']

/** Quanto deve ficar em cada par de profissional e etapa que foi mexido. */
export type Marks = Record<string, number>

export const keyOf = (worker: string, stage: string | null) => `${worker}|${stage ?? ''}`
const halves = (text: string) => Math.round(Number(text) * 2)
export const written = (value: number) => String(value / 2).replace('.', ',')

export type Cell = { value: number; closed: boolean; editable: boolean }
const EMPTY: Cell = { value: 0, closed: false, editable: true }

export function readDay(sheet: DaySheet, marks: Marks) {
  const saved = new Map(
    sheet.logs.map((log) => [
      keyOf(log.worker_id, log.stage_id),
      { value: halves(log.day_fraction), closed: log.closed, editable: log.editable },
    ]),
  )
  const cell = (worker: string, stage: string | null): Cell => {
    const key = keyOf(worker, stage)
    const found = saved.get(key) ?? EMPTY
    return key in marks ? { ...found, value: marks[key]! } : found
  }
  const pairs = new Set([...saved.keys(), ...Object.keys(marks)])
  const totals = new Map<string, number>()
  for (const key of pairs) {
    const worker = key.slice(0, key.indexOf('|'))
    const value = marks[key] ?? saved.get(key)?.value ?? 0
    totals.set(worker, (totals.get(worker) ?? 0) + value)
  }
  const total = (worker: string) => totals.get(worker) ?? 0
  return {
    cell,
    total,
    /** Tudo o que está marcado no dia, salvo ou não. */
    whole: [...totals.values()].reduce((sum, value) => sum + value, 0),
    /** Volta ao que já estava salvo: não há o que mandar. */
    same: (key: string, value: number) => (saved.get(key)?.value ?? 0) === value,
  }
}

const FRACTIONS: Fraction[] = ['0', '0.5', '1', '1.5']

export const logsOf = (marks: Marks) =>
  Object.entries(marks).map(([key, value]) => {
    const [worker_id, stage] = key.split('|') as [string, string]
    return { worker_id, stage_id: stage || null, day_fraction: FRACTIONS[value]! }
  })

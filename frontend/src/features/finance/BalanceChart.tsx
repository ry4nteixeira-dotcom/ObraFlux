/**
 * O saldo ao longo do tempo: linha cheia até hoje, pontilhada no que é previsto. A tabela logo
 * abaixo tem os mesmos números; aqui é só para ver de longe se o dinheiro vai faltar.
 */
import { useState } from 'react'
import { addDays, addMonths, daysUntil, showMonth, todayHere } from '../../lib/dates'
import { fromText, reais } from '../../lib/money'
import type { CashFlow } from './api'

export type Group = 'week' | 'month'

const HEIGHT = 144
const TOP = 26 // lugar do valor escrito em cima do último ponto
const BOTTOM = 26 // lugar do nome dos períodos

export const endOf = (group: Group, start: string) =>
  addDays(group === 'week' ? addDays(start, 7) : addMonths(start, 1), -1)

const shortMonth = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' })

/** "jan" ou "04/01" */
const short = (group: Group, start: string) =>
  group === 'week'
    ? start.slice(5).split('-').reverse().join('/')
    : shortMonth.format(Date.parse(start)).replace('.', '')

/** "no fim de janeiro de 2027" ou "no fim da semana de 04/01" */
const when = (group: Group, start: string) =>
  group === 'week' ? `no fim da semana de ${short(group, start)}` : `no fim de ${showMonth(start)}`

export function BalanceChart({ flow, group }: { flow: CashFlow; group: Group }) {
  const [on, setOn] = useState<number | null>(null)
  const today = todayHere()
  const { periods } = flow
  if (flow.today_balance === null || periods.length === 0) return null

  const first = periods[0]!.start
  const whole = daysUntil(endOf(group, periods.at(-1)!.start), first) + 1
  const at = (day: string) => ((daysUntil(day, first) + 1) / whole) * 100
  const now = Number(flow.today_balance)
  const past = periods
    .filter((period) => period.balance !== null && endOf(group, period.start) < today)
    .map((period) => ({ x: at(endOf(group, period.start)), value: Number(period.balance) }))
  const coming = periods
    .filter((period) => period.projected_balance !== null)
    .map((period) => ({
      x: at(endOf(group, period.start)),
      value: Number(period.projected_balance),
    }))
  const inside = first <= today && at(today) <= 100
  const here = { x: at(today), value: now }
  const done = inside ? [...past, here] : past
  const expected = inside ? [here, ...coming] : coming

  // o zero está sempre no desenho: é ele que diz se o dinheiro acaba
  const values = [0, ...done, ...expected].map((point) =>
    typeof point === 'number' ? point : point.value,
  )
  const [low, high] = [Math.min(...values), Math.max(...values)]
  const y = (value: number) =>
    TOP + (1 - (value - low) / (high - low || 1)) * (HEIGHT - TOP - BOTTOM)

  const lines = (points: { x: number; value: number }[], name: string) =>
    points
      .slice(1)
      .map((point, index) => (
        <line
          key={`${name}${point.x}`}
          className={name}
          x1={`${points[index]!.x}%`}
          y1={y(points[index]!.value)}
          x2={`${point.x}%`}
          y2={y(point.value)}
        />
      ))
  const last = expected.at(-1) ?? done.at(-1)!
  // o valor do último ponto fica acima da linha, também onde ela passa por trás dele
  const near = [...done, ...expected].filter((point) => point.x > 55)
  const label = Math.min(...near.map((point) => y(point.value))) - 12
  // o período apontado pode não existir mais depois de trocar a lista
  const chosen = periods[on ?? periods.length - 1] ?? periods.at(-1)!
  const value = chosen.projected_balance ?? chosen.balance
  const every = Math.ceil(periods.length / 8)

  return (
    <figure className="cash-figure">
      <svg
        className="cash-chart"
        height={HEIGHT}
        role="img"
        aria-label={`Saldo de ${reais(flow.today_balance)} hoje e de ${reais(
          fromText(periods.at(-1)!.projected_balance ?? periods.at(-1)!.balance ?? '0', 2),
        )} ${when(group, periods.at(-1)!.start)}`}
        onPointerLeave={() => setOn(null)}
      >
        {periods.map((period, index) => (
          <rect
            key={period.start}
            className={on === index ? 'cash-hit is-on' : 'cash-hit'}
            x={`${(index / periods.length) * 100}%`}
            width={`${100 / periods.length}%`}
            y={0}
            height={HEIGHT}
            onPointerEnter={() => setOn(index)}
            onPointerDown={() => setOn(index)}
          />
        ))}
        <line className="cash-zero" x1="0" x2="100%" y1={y(0)} y2={y(0)} />
        {lines(done, 'cash-line')}
        {lines(expected, 'cash-line is-expected')}
        {coming.map((point) => (
          <circle
            key={point.x}
            className="cash-dot is-expected"
            cx={`${point.x}%`}
            cy={y(point.value)}
            r={4}
          />
        ))}
        {done.map((point) => (
          <circle key={point.x} className="cash-dot" cx={`${point.x}%`} cy={y(point.value)} r={5} />
        ))}
        <text className="is-value" x={`${last.x}%`} y={label} textAnchor="end">
          {reais(fromText(last.value.toFixed(2), 2))}
        </text>
        {periods.map(
          (period, index) =>
            index % every === 0 && (
              <text
                key={period.start}
                x={`${((index + 0.5) / periods.length) * 100}%`}
                y={HEIGHT - 6}
                textAnchor="middle"
              >
                {short(group, period.start)}
              </text>
            ),
        )}
      </svg>
      <figcaption className="num">
        {value === null ? (
          'Sem saldo neste período'
        ) : (
          <>
            <b>{reais(value)}</b> {chosen.projected_balance === null ? '' : 'previstos '}
            {when(group, chosen.start)}
          </>
        )}
      </figcaption>
    </figure>
  )
}

/**
 * O dinheiro primeiro (editor-orcamento.md, composição B): o preço inteiro dividido em custo e
 * lucro. Puxar a divisa muda a margem; os três campos ao lado fazem o mesmo.
 */
import { useId, useRef, useState, type PointerEvent } from 'react'
import { MAX_MARGIN, MAX_MARKUP, parseTyped, percent, reais, show } from '../../lib/money'
import { NumberField } from '../../ui/Field'
import type { Draft, Totals } from './draft'
import { Fresh } from './Fresh'

type Rate = 'margin' | 'markup' | 'discount'
type OnRate = (rate: Rate, value: bigint) => void

export function Money({
  draft,
  totals,
  locked,
  onRate,
}: {
  draft: Draft
  totals: Totals
  locked: boolean
  onRate: OnRate
}) {
  const [dragging, setDragging] = useState(false)
  const total = reais(totals.total)
  const words =
    draft.kind === 'suppression'
      ? { total: 'Valor a abater', cost: 'Custo que sai', profit: 'Lucro que sai' }
      : { total: 'Total para o cliente', cost: 'Custo', profit: 'Lucro previsto' }
  return (
    <div className={total.length > 15 ? 'money is-long' : 'money'}>
      <dl className="money-sum">
        <div className="is-total">
          <dt>{words.total}</dt>
          <dd className="text-figure-1">
            <Fresh quiet={dragging}>{total}</Fresh>
          </dd>
        </div>
        <div>
          <dt>{words.cost}</dt>
          <dd className="text-figure-2">
            <Fresh>{reais(totals.cost)}</Fresh>
          </dd>
        </div>
        <div>
          <dt>{words.profit}</dt>
          <dd className="text-figure-2">
            <Fresh quiet={dragging}>{reais(totals.profit)}</Fresh>
          </dd>
        </div>
        <div className="is-margin">
          <dt>Margem efetiva</dt>
          <dd className="text-figure-2">
            <Fresh quiet={dragging}>{totals.margin === null ? '—' : percent(totals.margin)}</Fresh>
          </dd>
        </div>
      </dl>
      <Split
        draft={draft}
        totals={totals}
        locked={locked}
        dragging={dragging}
        onDragging={setDragging}
        onMargin={(margin) => onRate('margin', margin)}
      />
      <div className="price-fields">
        <RateField
          label="Margem desejada"
          unit="%"
          value={draft.margin}
          disabled={locked}
          refuse={(value) => (value > MAX_MARGIN ? 'A margem vai até 90,90%.' : '')}
          onChange={(value) => onRate('margin', value)}
        />
        <RateField
          label="Markup"
          unit="%"
          value={draft.markup}
          disabled={locked}
          refuse={(value) => (value > MAX_MARKUP ? 'O markup vai até 999,99%.' : '')}
          onChange={(value) => onRate('markup', value)}
        />
        <RateField
          label="Desconto"
          unit="R$"
          value={draft.discount}
          disabled={locked}
          refuse={(value) =>
            value > totals.sum ? 'O desconto não pode passar da soma dos preços.' : ''
          }
          onChange={(value) => onRate('discount', value)}
        />
      </div>
    </div>
  )
}

/** Enquanto se digita vale o texto; ao sair, o número certo volta escrito por extenso. */
function RateField({
  label,
  unit,
  value,
  disabled,
  refuse,
  onChange,
}: {
  label: string
  unit: string
  value: bigint
  disabled: boolean
  refuse: (value: bigint) => string
  onChange: (value: bigint) => void
}) {
  const [typed, setTyped] = useState<string | null>(null)
  const [error, setError] = useState('')
  // se o valor mudou por fora (o outro lado da conta, uma versão nova), o texto antigo não vale
  const current = typed !== null && (error !== '' || parseTyped(typed || '0', 2) === value)
  return (
    <NumberField
      label={label}
      unit={unit}
      after={unit === '%'}
      disabled={disabled}
      value={current ? typed : show(value)}
      error={error || undefined}
      onFocus={(event) => event.target.select()}
      onChange={(event) => {
        const text = event.target.value
        setTyped(text)
        const next = parseTyped(text || '0', 2)
        const problem = next === null ? 'Use só números, como 25,00.' : refuse(next)
        setError(problem)
        if (next !== null && !problem) onChange(next)
      }}
      onBlur={() => {
        setTyped(null)
        setError('')
      }}
    />
  )
}

function Split({
  draft,
  totals,
  locked,
  dragging,
  onDragging,
  onMargin,
}: {
  draft: Draft
  totals: Totals
  locked: boolean
  dragging: boolean
  onDragging: (dragging: boolean) => void
  onMargin: (margin: bigint) => void
}) {
  const id = useId()
  const before = useRef<bigint>(null)
  const { cost, total } = totals
  const share = total > 0n ? Number((cost * 10_000n) / total) / 100 : 100
  const movable = !locked && cost > 0n

  /** Do lugar do dedo para a margem que põe a divisa ali, já descontando o desconto. */
  function marginAt({ clientX, currentTarget }: PointerEvent): bigint {
    const { left, width } = currentTarget.getBoundingClientRect()
    const place = Math.min(Math.max((clientX - left) / width, 0.09), 1)
    const price = Number(cost) / place + Number(draft.discount)
    const margin = BigInt(Math.round((1 - Number(cost) / price) * 1000)) * 10n
    return margin < 0n ? 0n : margin
  }

  return (
    <div
      className={dragging ? 'split is-dragging' : 'split'}
      style={{ '--split-at': `${Math.min(Math.max(share, 0), 100)}%` } as object}
      onPointerDown={(event) => {
        if (!movable || event.button !== 0) return
        before.current = draft.margin
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={(event) => {
        if (before.current === null) return
        onDragging(true)
        onMargin(marginAt(event))
      }}
      onPointerUp={(event) => {
        if (before.current === null) return
        before.current = null
        onDragging(false)
        onMargin(marginAt(event))
      }}
      // o navegador ficou com o gesto, em geral para rolar a página: a margem volta à de antes
      onPointerCancel={() => {
        if (before.current === null) return
        onDragging(false)
        onMargin(before.current)
        before.current = null
      }}
    >
      <span className="split-profit" aria-hidden="true">
        Lucro
      </span>
      <span className="split-cost" aria-hidden="true">
        Custo
      </span>
      <i className="split-grip" />
      <input
        id={id}
        type="range"
        min={0}
        max={90.9}
        step={0.1}
        aria-label="Margem desejada, puxando a divisa entre custo e lucro"
        aria-valuetext={totals.margin === null ? 'sem preço' : percent(totals.margin)}
        value={Number(draft.margin) / 100}
        disabled={!movable}
        onChange={(event) => onMargin(BigInt(Math.round(Number(event.target.value) * 100)))}
      />
    </div>
  )
}

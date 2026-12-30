/** Um item por vez. Enter acrescenta o próximo: 40 itens se digitam sem tirar a mão do teclado. */
import { useEffect, useRef } from 'react'
import { reais } from '../../lib/money'
import { Drawer } from '../../ui/Drawer'
import { Field, NumberField, Select, TextArea } from '../../ui/Field'
import { CATEGORIES, readCost, readQuantity, type Category, type Line, type Totals } from './draft'

export function ItemDrawer({
  line,
  place,
  totals,
  hasPrevious,
  hasNext,
  onChange,
  onMove,
  onAdd,
  onRemove,
  onClose,
}: {
  line: Line
  place: string
  totals: Totals
  hasPrevious: boolean
  hasNext: boolean
  onChange: (changes: Partial<Omit<Line, 'id'>>) => void
  onMove: (step: -1 | 1) => void
  onAdd: () => void
  onRemove: () => void
  onClose: () => void
}) {
  const description = useRef<HTMLTextAreaElement>(null)
  const category = useRef<HTMLSelectElement>(null)
  // cada item começa pela descrição, com o texto pronto para ser trocado
  useEffect(() => {
    description.current?.focus()
    description.current?.select()
  }, [line.id])
  const own = totals.lines.get(line.id)

  return (
    <Drawer title={line.description.trim() || 'Item novo'} caption={place} onClose={onClose}>
      <form
        className="item-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          onAdd()
        }}
      >
        <TextArea
          ref={description}
          label="Descrição"
          rows={2}
          maxLength={300}
          value={line.description}
          onChange={(event) => onChange({ description: event.target.value })}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.shiftKey) return
            event.preventDefault()
            category.current?.focus()
          }}
        />
        <Select
          ref={category}
          label="Tipo"
          value={line.category}
          onChange={(event) => onChange({ category: event.target.value as Category })}
        >
          {Object.entries(CATEGORIES).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        <div className="item-pair">
          <Field
            label="Quantidade"
            inputMode="decimal"
            autoComplete="off"
            value={line.quantity}
            error={readQuantity(line.quantity) ? undefined : 'Mais que zero, até 4 casas'}
            onFocus={(event) => event.target.select()}
            onChange={(event) => onChange({ quantity: event.target.value })}
          />
          <Field
            label="Unidade"
            maxLength={10}
            autoComplete="off"
            value={line.unit}
            onFocus={(event) => event.target.select()}
            onChange={(event) => onChange({ unit: event.target.value })}
          />
        </div>
        <NumberField
          label="Custo unitário"
          value={line.cost}
          error={readCost(line.cost) === null ? 'Até 2 casas, como 12,50' : undefined}
          onFocus={(event) => event.target.select()}
          onChange={(event) => onChange({ cost: event.target.value })}
        />
        <dl className="statement item-result">
          <div>
            <dt>Custo do item</dt>
            <dd>
              <b>{reais(own?.cost ?? 0n)}</b>
            </dd>
          </div>
          <div>
            <dt>Preço para o cliente</dt>
            <dd className="text-figure-2">{reais(own?.price ?? 0n)}</dd>
          </div>
        </dl>
        <div className="item-foot">
          <button className="button">Adicionar outro</button>
          <button
            type="button"
            className="button button-secondary"
            disabled={!hasPrevious}
            onClick={() => onMove(-1)}
          >
            Anterior
          </button>
          <button
            type="button"
            className="button button-secondary"
            disabled={!hasNext}
            onClick={() => onMove(1)}
          >
            Próximo
          </button>
          <button type="button" className="button button-quiet" onClick={onRemove}>
            Excluir item
          </button>
        </div>
      </form>
    </Drawer>
  )
}

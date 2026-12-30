/** Escolher um item escrevendo parte do nome. Escolhido, ele ocupa o lugar do campo. */
import { useDeferredValue, useId, useState, type ReactNode } from 'react'
import type { UseQueryResult } from '@tanstack/react-query'
import { Icon } from './icons'

export type Picked = { id: string; name: string }
type Found = { items: Picked[]; total: number }

export function Picker({
  label,
  optional,
  value,
  onPick,
  error,
  plural,
  useFound,
  create,
}: {
  label: string
  optional?: boolean
  value: Picked | null
  onPick: (item: Picked | null) => void
  error?: string
  /** "Clientes", "Obras": o nome do grupo para quem usa leitor de tela. */
  plural: string
  useFound: (search: string, enabled: boolean) => Pick<UseQueryResult<Found>, 'data'>
  /** O botão que aparece quando nenhum tem exatamente o nome escrito. */
  create?: (search: string, picked: () => void) => ReactNode
}) {
  const id = useId()
  const [text, setText] = useState('')
  const search = useDeferredValue(text.trim())
  const found = useFound(search, !value)
  const items = found.data?.items ?? []
  const exact = items.some((item) => item.name.toLowerCase() === search.toLowerCase())
  const mark = optional && <span className="hint"> (opcional)</span>

  if (value) {
    return (
      <div className="control">
        <span className="field-label">
          {label}
          {mark}
        </span>
        <div className="picked">
          <b>{value.name}</b>
          <button type="button" className="link-button" onClick={() => onPick(null)}>
            {optional ? 'Tirar' : 'Trocar'}
          </button>
        </div>
      </div>
    )
  }
  return (
    <div className="control">
      <label className="field-label" htmlFor={id}>
        {label}
        {mark}
      </label>
      <input
        id={id}
        className="field"
        type="search"
        autoComplete="off"
        maxLength={160}
        placeholder="Escreva o nome"
        value={text}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(event) => setText(event.target.value)}
        // Enter escolhe quando só sobrou um, em vez de enviar o formulário
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return
          event.preventDefault()
          if (items.length === 1) onPick(items[0]!)
        }}
      />
      {error && (
        <span className="field-error" id={`${id}-error`}>
          <Icon name="atencao" /> {error}
        </span>
      )}
      {(items.length > 0 || (create && search.length > 1)) && (
        <div className="options" role="group" aria-label={`${plural} encontrados`}>
          {items.map((item) => (
            <button key={item.id} type="button" onClick={() => onPick(item)}>
              {item.name}
            </button>
          ))}
          {create && search.length > 1 && found.data && !exact && create(search, () => setText(''))}
        </div>
      )}
      <span className="sr-only" role="status">
        {found.data ? `${found.data.total} encontrados` : ''}
      </span>
    </div>
  )
}

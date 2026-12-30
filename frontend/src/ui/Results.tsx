/** Os estados e as páginas de toda lista (padrao-lista.md). Os filtros ficam no endereço. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { UseQueryResult } from '@tanstack/react-query'
import { useSearchParams } from 'react-router'
import { Failure, Loading } from './feedback'

export const PAGE_SIZE = 50
const TYPING_MS = 300

type Listed<T> = { items: T[]; total: number; page: number; page_size: number }

export function useFilters() {
  const [params, setParams] = useSearchParams()
  const set = useCallback(
    (changes: Record<string, string>, replace = false) =>
      setParams(
        (old) => {
          const next = new URLSearchParams(old)
          // outro filtro recomeça da primeira página
          if (!('pagina' in changes)) next.delete('pagina')
          for (const [name, value] of Object.entries(changes)) {
            if (value) next.set(name, value)
            else next.delete(name)
          }
          return next
        },
        { replace },
      ),
    [setParams],
  )
  const page = Math.max(1, Number.parseInt(params.get('pagina') ?? '', 10) || 1)
  return { get: (name: string) => params.get(name) ?? '', page, set }
}

/** Busca enquanto se digita, sem um pedido por letra. */
export function SearchBox({
  label,
  value,
  onSearch,
}: {
  label: string
  value: string
  onSearch: (text: string) => void
}) {
  const [text, setText] = useState(value)
  const [seen, setSeen] = useState(value)
  const [sent, setSent] = useState(value)
  // o endereço muda depois do envio: só o que vier de fora ("Limpar a busca", voltar) troca o texto
  if (value !== seen) {
    setSeen(value)
    if (value !== sent) {
      setSent(value)
      setText(value)
    }
  }
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  function search(next: string) {
    clearTimeout(timer.current)
    setSent(next.trim())
    onSearch(next.trim())
  }

  return (
    <label className="control toolbar-search">
      <span className="field-label">{label}</span>
      <input
        className="field"
        type="search"
        value={text}
        maxLength={160}
        onChange={(event) => {
          const next = event.target.value
          setText(next)
          clearTimeout(timer.current)
          timer.current = setTimeout(() => search(next), TYPING_MS)
        }}
        onKeyDown={(event) => event.key === 'Enter' && search(text)}
      />
    </label>
  )
}

export function Results<T>({
  query,
  empty,
  onPage,
  children,
}: {
  query: UseQueryResult<Listed<T>>
  empty: ReactNode
  onPage: (page: number) => void
  children: (items: T[]) => ReactNode
}) {
  if (query.isPending) return <Loading />
  if (query.isError) return <Failure error={query.error} retry={() => void query.refetch()} />
  const { items, total, page, page_size: size } = query.data
  if (total === 0) return empty
  return (
    <>
      {children(items)}
      {(total > size || page > 1) && (
        <nav className="pager" aria-label="Páginas">
          <span className="hint">
            {items.length > 0
              ? `${(page - 1) * size + 1} a ${(page - 1) * size + items.length} de ${total}`
              : `Nada nesta página, de ${total}`}
          </span>
          <span className="row">
            <button
              type="button"
              className="button button-secondary"
              disabled={page === 1}
              onClick={() => onPage(page - 1)}
            >
              Anterior
            </button>
            <button
              type="button"
              className="button button-secondary"
              disabled={page * size >= total}
              onClick={() => onPage(page + 1)}
            >
              Próxima
            </button>
          </span>
        </nav>
      )}
    </>
  )
}

export function Empty({
  title,
  children,
  action,
}: {
  title: string
  children?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="empty">
      <h2 className="text-title-3">{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}

import { useId, type ComponentProps, type ReactNode } from 'react'
import { Icon } from './icons'

type Common = { label: string; optional?: boolean; hint?: string; error?: string }

function Control({
  id,
  label,
  optional,
  hint,
  error,
  children,
}: Common & { id: string; children: ReactNode }) {
  return (
    <div className="control">
      <label className="field-label" htmlFor={id}>
        {label}
        {optional && <span className="hint"> (opcional)</span>}
      </label>
      {children}
      {hint && (
        <span className="hint" id={`${id}-hint`}>
          {hint}
        </span>
      )}
      {error && (
        <span className="field-error" id={`${id}-error`}>
          <Icon name="atencao" /> {error}
        </span>
      )}
    </div>
  )
}

function described(id: string, hint?: string, error?: string) {
  const ids = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean)
  return {
    'aria-invalid': error ? true : undefined,
    'aria-describedby': ids.length ? ids.join(' ') : undefined,
  }
}

export function Field({
  label,
  optional,
  hint,
  error,
  ...input
}: Common & ComponentProps<'input'>) {
  const id = useId()
  return (
    <Control id={id} label={label} optional={optional} hint={hint} error={error}>
      <input id={id} className="field" {...described(id, hint, error)} {...input} />
    </Control>
  )
}

export function Select({ label, hint, error, ...select }: Common & ComponentProps<'select'>) {
  const id = useId()
  return (
    <Control id={id} label={label} hint={hint} error={error}>
      <select id={id} className="field" {...described(id, hint, error)} {...select} />
    </Control>
  )
}

export function TextArea({
  label,
  optional,
  hint,
  error,
  ...area
}: Common & ComponentProps<'textarea'>) {
  const id = useId()
  return (
    <Control id={id} label={label} optional={optional} hint={hint} error={error}>
      <textarea id={id} className="field" rows={4} {...described(id, hint, error)} {...area} />
    </Control>
  )
}

/** Um número com a unidade grudada: "R$" antes, "%" depois. O valor é texto, como digitado. */
export function NumberField({
  label,
  optional,
  hint,
  error,
  unit = 'R$',
  after = false,
  ...input
}: Common & { unit?: string; after?: boolean } & ComponentProps<'input'>) {
  const id = useId()
  const mark = <span aria-hidden="true">{unit}</span>
  return (
    <Control id={id} label={label} optional={optional} hint={hint} error={error}>
      <span className={after ? 'affix is-after' : 'affix'}>
        {!after && mark}
        <input
          id={id}
          className="field"
          inputMode="decimal"
          autoComplete="off"
          {...described(id, hint, error)}
          {...input}
        />
        {after && mark}
      </span>
    </Control>
  )
}

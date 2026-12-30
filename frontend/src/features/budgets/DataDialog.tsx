/** Nome, cliente, validade e condições: o que aparece na proposta além dos itens. */
import { useState, type FormEvent } from 'react'
import { Dialog } from '../../ui/Dialog'
import { Field, TextArea } from '../../ui/Field'
import { ClientPicker, type Picked } from '../clients/ClientPicker'
import type { Draft } from './draft'

export function DataDialog({
  draft,
  onClose,
  onUse,
}: {
  draft: Draft
  onClose: () => void
  onUse: (data: Pick<Draft, 'client' | 'title' | 'validUntil' | 'terms'>) => void
}) {
  const [client, setClient] = useState<Picked | null>(draft.client)
  const [title, setTitle] = useState(draft.title)
  const [validUntil, setValidUntil] = useState(draft.validUntil)
  const [terms, setTerms] = useState(draft.terms)
  const [checked, setChecked] = useState(false)
  const short = title.trim().length < 2

  return (
    <Dialog title="Dados da proposta" onClose={onClose}>
      {(leave) => (
        <form
          className="stack"
          noValidate
          onSubmit={(event: FormEvent) => {
            event.preventDefault()
            setChecked(true)
            if (short || !client) return
            onUse({ client, title: title.trim(), validUntil, terms })
            leave()
          }}
        >
          <Field
            label="Obra"
            maxLength={160}
            value={title}
            error={checked && short ? 'Preencha este campo.' : undefined}
            onChange={(event) => setTitle(event.target.value)}
          />
          <ClientPicker
            value={client}
            error={checked && !client ? 'Escolha o cliente.' : undefined}
            onPick={setClient}
          />
          <Field
            label="Vale até"
            type="date"
            value={validUntil}
            onChange={(event) => setValidUntil(event.target.value)}
          />
          <TextArea
            label="Condições"
            optional
            hint="Pagamento, prazo e o que não está incluído."
            maxLength={5000}
            value={terms}
            onChange={(event) => setTerms(event.target.value)}
          />
          <div className="form-actions">
            <button className="button">Usar estes dados</button>
            <button type="button" className="button button-secondary" onClick={leave}>
              Voltar
            </button>
          </div>
        </form>
      )}
    </Dialog>
  )
}

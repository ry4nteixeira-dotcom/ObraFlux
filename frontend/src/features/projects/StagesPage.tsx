/** Etapas da obra: medir puxando a trena e, em outro modo, mudar nome, prazo e custo (RF-13). */
import { useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ApiError, call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import { fieldMessage, messageFor } from '../../lib/messages'
import { fromText, LIMIT, parseTyped, show, toText } from '../../lib/money'
import { Notice } from '../../ui/feedback'
import { Field, NumberField } from '../../ui/Field'
import { Icon } from '../../ui/icons'
import { Empty } from '../../ui/Results'
import { isOpen, keepProject, type Project } from './api'
import { useProject } from './ProjectLayout'
import { StageTapes } from './StageTapes'

const MAX_STAGES = 50

export function StagesPage() {
  const project = useProject()
  const open = isOpen(project.status)
  const [editing, setEditing] = useState(false)
  const edit = open && (
    <button type="button" className="button button-secondary" onClick={() => setEditing(true)}>
      {project.stages.length > 0 ? 'Editar etapas' : 'Criar etapas'}
    </button>
  )

  return (
    <section className="stack" aria-labelledby="h-etapas">
      <div className="section-head">
        <h2 id="h-etapas" className="text-title-2">
          Etapas
        </h2>
        {!editing && project.stages.length > 0 && edit}
      </div>
      {editing ? (
        <StageForm project={project} onDone={() => setEditing(false)} />
      ) : project.stages.length === 0 ? (
        <Empty title="Nenhuma etapa ainda" action={edit}>
          Divida a obra como ela vai andar: demolição, alvenaria, pintura. A trena mede cada uma.
        </Empty>
      ) : (
        <>
          {open && <p>Puxe a fita até onde o serviço chegou. Ela é salva quando você solta.</p>}
          <StageTapes project={project} />
        </>
      )}
    </section>
  )
}

type Row = {
  id: string
  name: string
  cost: string
  starts_on: string
  due_on: string
  /** Veio do orçamento: o custo e a presença dela só mudam por aditivo ou supressão (RN-31). */
  contract: boolean
}

const COST = 'Escreva um valor como 1.250,90.'

function StageForm({ project, onDone }: { project: Project; onDone: () => void }) {
  const queries = useQueryClient()
  const [rows, setRows] = useState<Row[]>(() =>
    project.stages.length === 0
      ? [blank()]
      : project.stages.map((stage) => ({
          id: stage.id,
          name: stage.name,
          cost: show(fromText(stage.planned_cost, 2)),
          starts_on: stage.starts_on ?? '',
          due_on: stage.due_on ?? '',
          contract: stage.from_budget,
        })),
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [sending, setSending] = useState(false)

  const change = (id: string, changes: Partial<Row>) =>
    setRows((old) => old.map((row) => (row.id === id ? { ...row, ...changes } : row)))

  function costOf(row: Row): string | null {
    const value = parseTyped(row.cost || '0', 2)
    return value === null || value > LIMIT ? null : toText(value, 2)
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    setFailure(null)
    const wrong: Record<string, string> = {}
    rows.forEach((row, index) => {
      if (!row.name.trim()) wrong[`${index}.name`] = 'Preencha este campo.'
      if (!row.contract && costOf(row) === null) wrong[`${index}.planned_cost`] = COST
    })
    setErrors(wrong)
    if (Object.keys(wrong).length > 0) return
    setSending(true)
    try {
      const stages = rows.map((row) => ({
        id: row.id,
        name: row.name,
        starts_on: row.starts_on || null,
        due_on: row.due_on || null,
        ...(row.contract ? {} : { planned_cost: costOf(row)! }),
      }))
      const params = { path: { project_id: project.id } }
      const next = await call(
        api.PUT('/api/v1/projects/{project_id}/stages', { params, body: { stages } }),
      )
      await keepProject(queries, next)
      onDone()
    } catch (error) {
      const known = error instanceof ApiError ? error.errors : []
      const told = known.flatMap(({ field, code }) => {
        const match = /^stages\.(\d+\.\w+)$/.exec(field)
        return match ? [[match[1]!, fieldMessage(match[1]!.split('.')[1]!, code)]] : []
      })
      setErrors(Object.fromEntries(told) as Record<string, string>)
      if (told.length === 0) setFailure(messageFor(error))
      setSending(false)
    }
  }

  return (
    <form className="stack" onSubmit={(event) => void save(event)} noValidate>
      {failure && <Notice tone="danger">{failure}</Notice>}
      {rows.some((row) => row.contract) && (
        <p className="hint">
          O custo que veio do orçamento só muda por aditivo ou supressão, com o aceite do cliente.
        </p>
      )}
      <ul className="stage-form">
        {rows.map((row, index) => (
          <li key={row.id}>
            <Field
              label="Nome da etapa"
              maxLength={160}
              value={row.name}
              error={errors[`${index}.name`]}
              onChange={(event) => change(row.id, { name: event.target.value })}
            />
            <NumberField
              label="Custo previsto"
              value={row.cost}
              disabled={row.contract}
              error={errors[`${index}.planned_cost`]}
              onChange={(event) => change(row.id, { cost: event.target.value })}
            />
            <Field
              label="Começo"
              type="date"
              value={row.starts_on}
              error={errors[`${index}.starts_on`]}
              onChange={(event) => change(row.id, { starts_on: event.target.value })}
            />
            <Field
              label="Entrega"
              type="date"
              value={row.due_on}
              error={errors[`${index}.due_on`]}
              onChange={(event) => change(row.id, { due_on: event.target.value })}
            />
            {!row.contract && (
              <button
                type="button"
                className="icon-button"
                aria-label={`Tirar ${row.name.trim() || 'etapa'}`}
                onClick={() => setRows((old) => old.filter((item) => item.id !== row.id))}
              >
                <Icon name="lixeira" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {rows.length < MAX_STAGES && (
        <div>
          <button
            type="button"
            className="button button-quiet add-button"
            onClick={() => setRows((old) => [...old, blank()])}
          >
            <Icon name="somar" /> Adicionar etapa
          </button>
        </div>
      )}
      <div className="form-actions">
        <button className="button" disabled={sending}>
          {sending ? 'Salvando…' : 'Salvar etapas'}
        </button>
        <button type="button" className="button button-secondary" onClick={onDone}>
          Voltar sem salvar
        </button>
      </div>
    </form>
  )
}

const blank = (): Row => ({
  id: crypto.randomUUID(),
  name: '',
  cost: '0,00',
  starts_on: '',
  due_on: '',
  contract: false,
})

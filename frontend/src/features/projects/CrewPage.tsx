/** A equipe da obra (RF-29): quem aparece primeiro no registro do dia. Não dá acesso a ninguém. */
import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { ApiError, call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import type { components } from '../../lib/api/schema'
import { fieldMessage, messageFor } from '../../lib/messages'
import { useFresh } from '../../lib/fresh'
import { Failure, Loading, Notice } from '../../ui/feedback'
import { Field } from '../../ui/Field'
import { Icon } from '../../ui/icons'
import { Picker } from '../../ui/Picker'
import { crewQuery, workersQuery } from '../workforce/api'
import { isOpen, type Project } from './api'
import { useProject } from './ProjectLayout'

type Member = components['schemas']['CrewMemberOut']

export function CrewPage() {
  const project = useProject()
  const crew = useFresh(crewQuery(project.id))
  return (
    <section className="stack" aria-labelledby="h-equipe">
      <h2 id="h-equipe" className="text-title-2">
        Equipe
      </h2>
      <p>
        Quem está aqui aparece primeiro na hora de registrar o dia. Para alguém <em>entrar</em> no
        sistema e ver esta obra, use{' '}
        <Link to={`/obras/${project.id}/acesso`} viewTransition>
          Acesso de campo
        </Link>
        .
      </p>
      {crew.isPending && <Loading />}
      {crew.isError && <Failure error={crew.error} retry={() => void crew.refetch()} />}
      {crew.data && <CrewForm project={project} saved={crew.data.items} />}
    </section>
  )
}

function CrewForm({ project, saved }: { project: Project; saved: Member[] }) {
  const queries = useQueryClient()
  const locked = !isOpen(project.status)
  const [members, setMembers] = useState(saved)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [state, setState] = useState<'idle' | 'sending' | 'saved'>('idle')

  const update = (next: Member[]) => {
    setMembers(next)
    setState('idle')
  }
  const change = (id: string, changes: Partial<Member>) =>
    update(members.map((item) => (item.worker_id === id ? { ...item, ...changes } : item)))

  async function save(event: FormEvent) {
    event.preventDefault()
    setState('sending')
    setFailure(null)
    setErrors({})
    try {
      const next = await call(
        api.PUT('/api/v1/projects/{project_id}/workers', {
          params: { path: { project_id: project.id } },
          body: {
            workers: members.map((item) => ({
              worker_id: item.worker_id,
              role_note: item.role_note?.trim() || null,
              starts_on: item.starts_on || null,
              ends_on: item.ends_on || null,
            })),
          },
        }),
      )
      queries.setQueryData(crewQuery(project.id).queryKey, next)
      await queries.invalidateQueries({ queryKey: ['work-logs', 'day'], refetchType: 'none' })
      setState('saved')
    } catch (error) {
      const known = error instanceof ApiError ? error.errors : []
      const told = known.flatMap(({ field, code }) => {
        const match = /^workers\.(\d+\.\w+)$/.exec(field)
        return match ? [[match[1]!, fieldMessage(match[1]!.split('.')[1]!, code)]] : []
      })
      setErrors(Object.fromEntries(told) as Record<string, string>)
      if (told.length === 0) setFailure(messageFor(error))
      setState('idle')
    }
  }

  const useFound = (search: string, enabled: boolean) => {
    const found = useQuery({ ...workersQuery(search, { page_size: 20 }), enabled })
    const known = new Set(members.map((item) => item.worker_id))
    const items = (found.data?.items ?? []).filter((item) => !known.has(item.id)).slice(0, 6)
    return { data: found.data && { items, total: items.length } }
  }

  return (
    <form className="stack crew-form" onSubmit={(event) => void save(event)} noValidate>
      {failure && <Notice tone="danger">{failure}</Notice>}
      {state === 'saved' && <Notice tone="success">Equipe salva.</Notice>}
      {members.length === 0 && <p className="hint">Ninguém nesta equipe ainda.</p>}
      {members.length > 0 && (
        <ul className="stage-form is-crew">
          {members.map((member, index) => (
            <li key={member.worker_id}>
              <span className="list-main">
                <b>{member.name}</b>
                {member.trade && <span className="hint">{member.trade}</span>}
              </span>
              <Field
                label="Função nesta obra"
                maxLength={200}
                disabled={locked}
                value={member.role_note ?? ''}
                error={errors[`${index}.role_note`]}
                onChange={(event) => change(member.worker_id, { role_note: event.target.value })}
              />
              <Field
                label="De"
                type="date"
                disabled={locked}
                value={member.starts_on ?? ''}
                error={errors[`${index}.starts_on`]}
                onChange={(event) => change(member.worker_id, { starts_on: event.target.value })}
              />
              <Field
                label="Até"
                type="date"
                disabled={locked}
                value={member.ends_on ?? ''}
                error={errors[`${index}.ends_on`]}
                onChange={(event) => change(member.worker_id, { ends_on: event.target.value })}
              />
              {!locked && (
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Tirar ${member.name}`}
                  onClick={() =>
                    update(members.filter((item) => item.worker_id !== member.worker_id))
                  }
                >
                  <Icon name="lixeira" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!locked && (
        <>
          <Picker
            label="Adicionar profissional"
            plural="Profissionais"
            value={null}
            useFound={useFound}
            onPick={(item) =>
              item &&
              update([
                ...members,
                {
                  worker_id: item.id,
                  name: item.name,
                  trade: null,
                  role_note: null,
                  starts_on: null,
                  ends_on: null,
                },
              ])
            }
          />
          <p className="hint">
            Não achou? <Link to="/profissionais/novo">Cadastre o profissional</Link> primeiro.
          </p>
          <div className="form-actions">
            <button className="button" disabled={state === 'sending'}>
              {state === 'sending' ? 'Salvando…' : 'Salvar equipe'}
            </button>
          </div>
        </>
      )}
    </form>
  )
}

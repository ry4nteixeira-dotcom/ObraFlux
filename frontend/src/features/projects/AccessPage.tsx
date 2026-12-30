/** Quem do campo vê esta obra (RF-39). Marcar e desmarcar vale na hora. */
import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useOutletContext } from 'react-router'
import { call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import { messageFor } from '../../lib/messages'
import { Failure, Loading, Notice } from '../../ui/feedback'
import { Empty } from '../../ui/Results'
import type { Project } from './api'

export function AccessPage() {
  const project = useOutletContext<Project>()
  const queries = useQueryClient()
  const [failure, setFailure] = useState<string | null>(null)
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const params = { path: { project_id: project.id } }
  const queryKey = ['projects', project.id, 'members']
  const members = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      call(api.GET('/api/v1/projects/{project_id}/members', { params, signal })),
  })
  const people = members.data?.items ?? []
  // um envio por vez, sempre com a lista inteira: só a última escolha precisa chegar
  const queue = useRef(Promise.resolve())
  const latest = useRef(0)

  function toggle(id: string, has: boolean) {
    const items = people.map((person) =>
      person.membership_id === id ? { ...person, has_access: has } : person,
    )
    queries.setQueryData(queryKey, { items })
    const turn = ++latest.current
    setFailure(null)
    setState('saving')
    queue.current = queue.current.then(() => save(turn, items))
  }

  async function save(turn: number, items: typeof people) {
    if (turn !== latest.current) return
    const membership_ids = items
      .filter((person) => person.has_access)
      .map((person) => person.membership_id)
    try {
      await call(
        api.PUT('/api/v1/projects/{project_id}/members', { params, body: { membership_ids } }),
      )
      if (turn === latest.current) setState('saved')
    } catch (error) {
      setState('idle')
      setFailure(messageFor(error))
      await queries.invalidateQueries({ queryKey })
    }
  }

  return (
    <section className="stack" aria-labelledby="h-acesso">
      <h2 id="h-acesso" className="text-title-2">
        Acesso de campo
      </h2>
      <p>
        Quem tem o papel Campo só vê as obras marcadas aqui, e nunca vê valores. O escritório vê
        todas.
      </p>
      {failure && <Notice tone="danger">{failure}</Notice>}
      <span className="sr-only" role="status">
        {state === 'saving' ? 'Salvando…' : state === 'saved' ? 'Salvo' : ''}
      </span>
      {members.isPending && <Loading />}
      {members.isError && <Failure error={members.error} retry={() => void members.refetch()} />}
      {members.data && people.length === 0 && (
        <Empty title="Ninguém tem o papel Campo ainda">
          Convide o encarregado em <Link to="/pessoas">Pessoas e convites</Link>, com o papel Campo.
        </Empty>
      )}
      {people.length > 0 && (
        <ul className="list">
          {people.map((person) => (
            <li key={person.membership_id}>
              <label className="check">
                <input
                  type="checkbox"
                  checked={person.has_access}
                  onChange={(event) => toggle(person.membership_id, event.target.checked)}
                />
                <span>{person.name}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

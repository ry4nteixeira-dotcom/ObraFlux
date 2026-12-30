/** Mudar a situação da obra (RN-43): só o que a obra permite agora, com a consequência de cada. */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { ApiError, call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import { messageFor } from '../../lib/messages'
import { Dialog } from '../../ui/Dialog'
import { Notice } from '../../ui/feedback'
import { entriesQuery } from '../finance/api'
import { keepProject, type Project, type Status } from './api'

type Step = { label: string; doing: string; why: string; danger?: boolean }

function stepOf(from: Status, to: Status): Step {
  if (to === 'active') {
    if (from === 'paused') {
      return { label: 'Retomar a obra', doing: 'Retomando…', why: 'Volta a receber diárias.' }
    }
    if (from === 'completed') {
      return {
        label: 'Reabrir a obra',
        doing: 'Reabrindo…',
        why: 'Volta a receber custos, diárias e aditivos.',
      }
    }
    return {
      label: 'Começar a obra',
      doing: 'Começando…',
      why: 'Ela passa a contar como em andamento.',
    }
  }
  if (to === 'paused') {
    return {
      label: 'Pausar a obra',
      doing: 'Pausando…',
      why: 'Não recebe diárias enquanto estiver pausada. Contas e aditivos continuam.',
    }
  }
  if (to === 'completed') {
    return {
      label: 'Concluir a obra',
      doing: 'Concluindo…',
      why: 'Sai do painel e deixa de receber custos, diárias e aditivos. Um administrador pode reabrir.',
    }
  }
  return {
    label: 'Cancelar a obra',
    doing: 'Cancelando…',
    why: 'Deixa de receber qualquer mudança e não pode ser reaberta. O histórico continua.',
    danger: true,
  }
}

export function StatusDialog({ project, onClose }: { project: Project; onClose: () => void }) {
  const queries = useQueryClient()
  const [chosen, setChosen] = useState<Status>(project.next_statuses[0]!)
  const [sending, setSending] = useState(false)
  const [failure, setFailure] = useState<unknown>(null)
  const step = stepOf(project.status, chosen)
  const ending = chosen === 'completed' || chosen === 'canceled'
  // conta em aberto só avisa; diária em aberto bloqueia (RN-13)
  const bills = useQuery({
    ...entriesQuery({ project_id: project.id, status: 'open', page_size: 1 }),
    enabled: ending,
  })
  const open = ending ? (bills.data?.total ?? 0) : 0

  async function change(leave: () => void) {
    setSending(true)
    setFailure(null)
    try {
      const next = await call(
        api.POST('/api/v1/projects/{project_id}/status', {
          params: { path: { project_id: project.id } },
          body: { status: chosen },
        }),
      )
      await keepProject(queries, next)
      leave()
    } catch (error) {
      setFailure(error)
      setSending(false)
    }
  }

  return (
    <Dialog title="Mudar a situação da obra" onClose={onClose}>
      {(leave) => (
        <>
          {failure !== null && (
            <Notice tone="danger">
              {messageFor(failure)}{' '}
              {failure instanceof ApiError && failure.code === 'open_work_logs' && (
                <Link to={`/diarias?obra=${project.id}`}>Fechar as diárias</Link>
              )}
            </Notice>
          )}
          <fieldset className="next-steps">
            <legend className="sr-only">Nova situação</legend>
            {project.next_statuses.map((status) => {
              const option = stepOf(project.status, status)
              return (
                <label key={status}>
                  <input
                    type="radio"
                    name="status"
                    checked={chosen === status}
                    onChange={() => setChosen(status)}
                  />
                  <b>{option.label}</b>
                  <span className="hint">{option.why}</span>
                </label>
              )
            })}
          </fieldset>
          {open > 0 && (
            <Notice>
              {`Esta obra tem ${open} ${open === 1 ? 'conta' : 'contas'} em aberto. ${
                open === 1 ? 'Ela continua valendo' : 'Elas continuam valendo'
              } depois disso.`}
            </Notice>
          )}
          <div className="form-actions">
            <button
              type="button"
              className={step.danger ? 'button button-danger' : 'button'}
              disabled={sending}
              onClick={() => void change(leave)}
            >
              {sending ? step.doing : step.label}
            </button>
            <button type="button" className="button button-secondary" onClick={leave}>
              Voltar
            </button>
          </div>
        </>
      )}
    </Dialog>
  )
}

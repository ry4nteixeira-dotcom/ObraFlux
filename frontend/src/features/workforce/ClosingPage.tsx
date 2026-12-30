/** Fechar diárias (RF-19): a pessoa vê quanto cada um recebe e fecha exatamente aquilo. */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router'
import { ApiError, call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import type { components } from '../../lib/api/schema'
import { showDay, todayHere } from '../../lib/dates'
import { messageFor } from '../../lib/messages'
import { reais } from '../../lib/money'
import { useAdmin } from '../../lib/session'
import { ExportButton } from '../../ui/ExportButton'
import { Failure, Loading, Notice } from '../../ui/feedback'
import { Field, Select } from '../../ui/Field'
import { Page } from '../../ui/Page'
import { Empty } from '../../ui/Results'
import { projectQuery, projectsQuery } from '../projects/api'
import { days, logsChanged } from './api'

type Preview = components['schemas']['PreviewOut']
type Done = components['schemas']['ClosingOut']

export function ClosingPage() {
  const admin = useAdmin()
  const [params] = useSearchParams()
  const from = params.get('obra')
  const [project_id, setProject] = useState(from)
  // obra encerrada também tem diária para fechar, quando um fechamento é cancelado (RN-13)
  const projects = useQuery(projectsQuery({ page_size: 100 }))
  const origin = useQuery({ ...projectQuery(from ?? ''), enabled: Boolean(from) })
  const options = projects.data?.items ?? []
  const [until, setUntil] = useState(todayHere)
  const [done, setDone] = useState<Done | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const preview = useQuery({
    queryKey: ['work-logs', 'closing', project_id, until],
    queryFn: ({ signal }) =>
      call(api.POST('/api/v1/work-logs/closing/preview', { body: { project_id, until }, signal })),
    // sempre do servidor: é isto que a pessoa vai confirmar
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
  })

  return (
    <Page
      title="Fechar diárias"
      description="Junta as diárias em aberto e cria uma conta a pagar por profissional, obra e etapa."
      back={
        from
          ? { to: `/obras/${from}/diarias`, label: 'Diárias da obra' }
          : { to: '/profissionais', label: 'Profissionais' }
      }
    >
      <div className="stack">
        {done && (
          <Notice tone="success">
            {done.entries === 1
              ? '1 conta a pagar criada, '
              : `${done.entries} contas a pagar criadas, `}
            {reais(done.total)} no total. <Link to="/financeiro">Ver contas a pagar</Link>
          </Notice>
        )}
        {failure && <Notice tone="danger">{failure}</Notice>}
        <div className="toolbar closing-filters">
          <Field
            label="Diárias até"
            type="date"
            max={todayHere()}
            value={until}
            onChange={(event) => {
              if (event.target.value) setUntil(event.target.value)
              setDone(null)
            }}
          />
          <Select
            label="Obra"
            value={project_id ?? ''}
            onChange={(event) => {
              setProject(event.target.value || null)
              setDone(null)
            }}
          >
            <option value="">Todas as obras</option>
            {from && !options.some((item) => item.id === from) && (
              <option value={from}>{origin.data?.name ?? 'Esta obra'}</option>
            )}
            {options.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </Select>
        </div>
        {preview.isPending && <Loading />}
        {preview.isError && <Failure error={preview.error} retry={() => void preview.refetch()} />}
        {preview.data &&
          (preview.data.groups.length === 0 ? (
            <Empty title="Nenhuma diária em aberto">
              Tudo o que foi registrado até {showDay(until)} já virou conta a pagar.
            </Empty>
          ) : (
            <Groups
              preview={preview.data}
              onDone={(result) => {
                setFailure(null)
                setDone(result)
              }}
              onFail={async (error) => {
                setDone(null)
                setFailure(messageFor(error))
                // alguém mexeu enquanto a pessoa conferia: mostra como está agora
                const old = error instanceof ApiError && error.code === 'closing_changed'
                if (old) await preview.refetch()
              }}
            />
          ))}
        {admin && (
          <ExportButton
            name="diarias.csv"
            file={() => api.GET('/api/v1/exports/work-logs.csv', { parseAs: 'blob' })}
          >
            Baixar planilha de diárias
          </ExportButton>
        )}
      </div>
    </Page>
  )
}

function Groups({
  preview,
  onDone,
  onFail,
}: {
  preview: Preview
  onDone: (result: Done) => void
  onFail: (error: unknown) => Promise<void>
}) {
  const queries = useQueryClient()
  const [dueOn, setDueOn] = useState(todayHere)
  const [sending, setSending] = useState(false)
  const whole = preview.groups.reduce((sum, group) => sum + Number(group.days), 0)

  async function close() {
    setSending(true)
    try {
      const result = await call(
        api.POST('/api/v1/work-logs/closing', {
          body: {
            work_log_ids: preview.groups.flatMap((group) => group.work_log_ids),
            fingerprint: preview.fingerprint,
            due_on: dueOn,
          },
        }),
      )
      onDone(result)
      await logsChanged(queries)
    } catch (error) {
      await onFail(error)
    }
    setSending(false)
  }

  return (
    <>
      <table className="closing num">
        <thead>
          <tr>
            <th scope="col">Profissional</th>
            <th scope="col" className="right">
              Diárias
            </th>
            <th scope="col" className="right">
              Valor
            </th>
          </tr>
        </thead>
        <tbody>
          {preview.groups.map((group) => (
            <tr key={`${group.worker.id}${group.project.id}${group.stage?.id}`}>
              <th scope="row">
                <b>{group.worker.name}</b>
                <span className="hint">
                  {group.project.name}
                  {group.stage && `, ${group.stage.name}`}
                </span>
              </th>
              <td className="right">{group.days.replace('.', ',')}</td>
              <td className="right">{reais(group.amount)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            <td className="right">{String(whole).replace('.', ',')}</td>
            <td className="right">
              <b>{reais(preview.total)}</b>
            </td>
          </tr>
        </tfoot>
      </table>
      {preview.more && (
        <p className="hint">
          Estas são as 500 mais antigas. Depois de fechar, as outras aparecem aqui.
        </p>
      )}
      <Field
        label="Vencimento"
        type="date"
        hint="Quando você vai pagar."
        value={dueOn}
        onChange={(event) => setDueOn(event.target.value)}
      />
      <div className="form-actions">
        <button
          type="button"
          className="button"
          disabled={sending || !dueOn}
          onClick={() => void close()}
        >
          {sending ? 'Fechando…' : `Fechar ${days(whole)}`}
        </button>
      </div>
    </>
  )
}

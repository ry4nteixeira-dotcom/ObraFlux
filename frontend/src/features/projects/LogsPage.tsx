/** As diárias da obra, com o que ainda falta fechar (RF-18, RF-19). */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { showDay } from '../../lib/dates'
import { reais } from '../../lib/money'
import { Icon } from '../../ui/icons'
import { Empty, Results } from '../../ui/Results'
import { days, logsQuery, type LogRow } from '../workforce/api'
import { isOpen } from './api'
import { useProject } from './ProjectLayout'

export function LogsPage() {
  const project = useProject()
  const [page, setPage] = useState(1)
  const logs = useQuery(logsQuery({ project_id: project.id, page }))
  const open = useQuery(logsQuery({ project_id: project.id, status: 'open', page_size: 1 }))
  const waiting = open.data && open.data.total > 0
  const takes = isOpen(project.status) && project.status !== 'paused'
  return (
    <section className="stack" aria-labelledby="h-diarias">
      <h2 id="h-diarias" className="text-title-2">
        Diárias
      </h2>
      {waiting && (
        <p className="num">
          <b>{days(open.data.days_total)}</b> em aberto, <b>{reais(open.data.amount_total)}</b>.
          Fechar transforma em conta a pagar.
        </p>
      )}
      <div className="form-actions">
        {takes && (
          <Link className="button" to={`/hoje?obra=${project.id}`} viewTransition>
            Registrar diária
          </Link>
        )}
        {waiting && (
          <Link
            className="button button-secondary"
            to={`/diarias?obra=${project.id}`}
            viewTransition
          >
            Fechar diárias
          </Link>
        )}
      </div>
      <Results
        query={logs}
        onPage={setPage}
        empty={
          <Empty title="Nenhuma diária nesta obra ainda">
            Registre quem trabalhou em cada etapa, no fim do dia.
          </Empty>
        }
      >
        {(items) => (
          <ul className="list">
            {items.map((log) => (
              <Row key={log.id} log={log} />
            ))}
          </ul>
        )}
      </Results>
    </section>
  )
}

function Row({ log }: { log: LogRow }) {
  return (
    <li>
      <span className="list-main">
        <b>{log.worker.name}</b>
        <span className="hint num">
          {showDay(log.work_date)}, {days(log.day_fraction)}
          {log.stage && `, ${log.stage.name}`}
        </span>
      </span>
      <span className="list-aside">
        <b>{reais(log.amount)}</b>
        {log.closed ? (
          <Link className="status status-ok" to={`/financeiro/${log.entry_id}`} viewTransition>
            <Icon name="feito" /> Fechada
          </Link>
        ) : (
          <span className="status">
            <Icon name="espera" /> Em aberto
          </span>
        )}
      </span>
    </li>
  )
}

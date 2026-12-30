/** Contas em lista: o que é, de quem, quando e quanto. Na obra, os dois lados com o sinal. */
import { useState } from 'react'
import { Link } from 'react-router'
import { showDay, todayHere } from '../../lib/dates'
import { reais } from '../../lib/money'
import { useAdmin } from '../../lib/session'
import { Icon } from '../../ui/icons'
import { statusOf, type Entry } from './api'
import { PayDialog } from './PayDialog'
import './finance.css'

export function EntryRows({ entries, ofProject }: { entries: Entry[]; ofProject?: boolean }) {
  const [paying, setPaying] = useState<Entry | null>(null)
  const today = todayHere()
  // na obra, o que já venceu ou aconteceu fica acima de hoje; o que falta, abaixo
  const next = ofProject ? entries.findIndex((entry) => entry.due_on > today) : -1
  return (
    <>
      <ul className="list entry-list">
        {entries.map((entry, index) => [
          index === next && index > 0 && (
            <li key="hoje" className="list-today num">
              Hoje, {showDay(today)}
            </li>
          ),
          <Row key={entry.id} entry={entry} ofProject={ofProject} onPay={() => setPaying(entry)} />,
        ])}
      </ul>
      {paying && <PayDialog entry={paying} onClose={() => setPaying(null)} />}
    </>
  )
}

function Row({
  entry,
  ofProject,
  onPay,
}: {
  entry: Entry
  ofProject?: boolean
  onPay: () => void
}) {
  const admin = useAdmin()
  const status = statusOf(entry)
  const waiting = entry.status === 'open' || entry.status === 'overdue'
  // a parcela do contrato já tem o nome da obra
  const project = entry.project?.name === entry.description ? undefined : entry.project?.name
  const place = [!ofProject && project, entry.stage?.name].filter(Boolean).join(', ')
  const sign = entry.direction === 'payable' ? '−\u00a0' : '+\u00a0'
  return (
    <li className={entry.status === 'canceled' ? 'is-canceled' : undefined}>
      <span className="list-main">
        <Link className="entry-name" to={`/financeiro/${entry.id}`} viewTransition>
          {entry.description}
        </Link>
        {entry.counterparty && <span className="hint">{entry.counterparty}</span>}
        {place && <span className="hint">{place}</span>}
        {entry.installment_no && (
          <span className="hint num">
            Parcela {entry.installment_no} de {entry.installment_count}
          </span>
        )}
      </span>
      <span className="list-aside">
        <b>
          {ofProject && sign}
          {reais(entry.amount)}
        </b>
        <span className={`status ${status.tone}`}>
          <Icon name={status.icon} /> {status.label}
        </span>
      </span>
      {admin && (
        <span className="entry-act">
          {waiting && (
            <button
              type="button"
              className="button button-secondary"
              aria-label={`Dar baixa em ${entry.description}`}
              onClick={onPay}
            >
              Dar baixa
            </button>
          )}
        </span>
      )}
    </li>
  )
}

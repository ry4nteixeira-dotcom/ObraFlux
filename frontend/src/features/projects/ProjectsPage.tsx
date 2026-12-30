/** Obras (RF-12, RF-39): as que andam primeiro, cada uma com a sua trena. */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { showDay } from '../../lib/dates'
import { reais } from '../../lib/money'
import type { Me } from '../../lib/session'
import { Select } from '../../ui/Field'
import { Icon } from '../../ui/icons'
import { Page } from '../../ui/Page'
import { Empty, Results, SearchBox, useFilters } from '../../ui/Results'
import { carryRuler, Ruler } from '../../ui/Ruler'
import {
  projectsQuery,
  STATUS,
  type FieldProjectRow,
  type ProjectRow,
  type StatusFilter,
} from './api'
import './project.css'

const FILTERS: Record<string, { status?: StatusFilter; label: string }> = {
  andamento: { status: 'open', label: 'Em andamento' },
  concluidas: { status: 'completed', label: 'Concluídas' },
  canceladas: { status: 'canceled', label: 'Canceladas' },
  todas: { label: 'Todas' },
}

export function ProjectsPage({ me }: { me: Me }) {
  const field = me.organization?.role === 'field'
  const filters = useFilters()
  const search = filters.get('busca')
  const chosen = FILTERS[filters.get('situacao')] ?? FILTERS.andamento!
  const projects = useQuery({
    ...projectsQuery({ search, status: chosen.status, page: filters.page }),
    placeholderData: keepPreviousData,
  })
  const filtered = search !== '' || chosen !== FILTERS.andamento
  const create = !field && (
    <Link className="button" to="/obras/nova" viewTransition>
      Cadastrar obra
    </Link>
  )

  return (
    <Page
      title="Obras"
      description={field ? 'As obras liberadas para você.' : 'Quanto cada uma já andou.'}
    >
      <div className="toolbar" role="search">
        <SearchBox
          label="Buscar por obra, cliente ou número"
          value={search}
          onSearch={(busca) => filters.set({ busca }, true)}
        />
        <Select
          label="Situação"
          value={filters.get('situacao') || 'andamento'}
          onChange={(event) =>
            filters.set({
              situacao: event.target.value === 'andamento' ? '' : event.target.value,
            })
          }
        >
          {Object.entries(FILTERS).map(([value, { label }]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        {create}
      </div>
      <Results<ProjectRow | FieldProjectRow>
        query={projects}
        onPage={(page) => filters.set({ pagina: String(page) })}
        empty={
          filtered ? (
            <Empty
              title={search ? `Nenhuma obra com "${search}"` : `Nenhuma obra em "${chosen.label}"`}
              action={
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => filters.set({ busca: '', situacao: '' })}
                >
                  Voltar às obras em andamento
                </button>
              }
            />
          ) : field ? (
            <Empty title="Nenhuma obra para você ainda">
              Peça a quem cuida das obras para liberar o seu acesso.
            </Empty>
          ) : (
            <Empty title="Nenhuma obra ainda" action={create}>
              Quando um cliente aceita um orçamento, ele vira obra em um clique. Também dá para
              cadastrar uma obra que já está em andamento.
            </Empty>
          )
        }
      >
        {(items) => (
          <ul className="list project-list">
            {items.map((project, index) => (
              <Row key={project.id} project={project} order={index} />
            ))}
          </ul>
        )}
      </Results>
    </Page>
  )
}

function Row({ project, order }: { project: ProjectRow | FieldProjectRow; order: number }) {
  const status = STATUS[project.status]
  return (
    <li>
      <span className="list-main">
        <Link
          className="text-title-3"
          to={`/obras/${project.id}`}
          viewTransition
          onClick={(event) => carryRuler(event.currentTarget.closest('li'))}
        >
          {project.name}
        </Link>
        <span className="hint">{project.client_name}</span>
        <span className="hint num">
          {project.due_on ? `Entrega ${showDay(project.due_on)}` : 'Sem data de entrega'}
        </span>
      </span>
      {project.progress === null ? (
        <p className="hint">Sem etapas ainda</p>
      ) : (
        <Ruler layout="list" progress={Number(project.progress)} pull={order} />
      )}
      <span className="list-aside">
        {'contracted' in project && <b>{reais(project.contracted)}</b>}
        {project.overdue ? (
          <span className="status status-danger">
            <Icon name="atencao" /> Entrega vencida
          </span>
        ) : (
          <span className={`status ${status.tone}`}>
            <Icon name={status.icon} /> {status.label}
          </span>
        )}
      </span>
    </li>
  )
}

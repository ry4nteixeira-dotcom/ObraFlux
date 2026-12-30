/** A obra para quem é do campo: endereço, prazo e as trenas. Nenhum valor existe aqui (SEC-09). */
import { Link } from 'react-router'
import { showDay } from '../../lib/dates'
import { Icon } from '../../ui/icons'
import { Empty } from '../../ui/Results'
import { Ruler } from '../../ui/Ruler'
import { isOpen, STATUS, type FieldProject } from './api'
import { StageTapes } from './StageTapes'

export function FieldProjectView({ project }: { project: FieldProject }) {
  const facts = [
    ['Cliente', project.client_name],
    ['Endereço', project.address],
    ['Situação', STATUS[project.status].label],
    ['Entrega', project.due_on && showDay(project.due_on)],
  ].filter(([, value]) => value)
  return (
    <>
      <header className="work is-field on-frame">
        <div className="work-top">
          <Link className="back-link" to="/obras" viewTransition>
            <Icon name="voltar" /> Obras
          </Link>
        </div>
        <h1 className="text-title-1">{project.name}</h1>
        <div className="work-status">
          <dl className="facts">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {project.overdue && (
            <span className="notice">
              <Icon name="atencao" /> Entrega vencida
            </span>
          )}
        </div>
        {project.progress !== null && <Ruler layout="hero" progress={Number(project.progress)} />}
      </header>
      <main id="conteudo" className="paper on-surface" tabIndex={-1}>
        <section className="stack" aria-labelledby="h-avanco">
          <h2 id="h-avanco" className="text-title-2">
            Quanto avançou
          </h2>
          {project.stages.length === 0 ? (
            <Empty title="Esta obra ainda não tem etapas">
              Peça a quem cuida dela para dividir o serviço.
            </Empty>
          ) : (
            <>
              {isOpen(project.status) && (
                <p>Puxe a fita até onde o serviço chegou. Ela é salva quando você solta.</p>
              )}
              <StageTapes project={project} />
            </>
          )}
        </section>
      </main>
    </>
  )
}

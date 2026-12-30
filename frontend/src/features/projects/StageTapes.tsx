/** Informar o progresso: cada etapa com a trena que se puxa (RF-13). Serve ao escritório e ao campo. */
import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import { showDate, showDay } from '../../lib/dates'
import { messageFor } from '../../lib/messages'
import { Notice } from '../../ui/feedback'
import { Icon } from '../../ui/icons'
import { PullRuler } from '../../ui/Ruler'
import { isOpen, keepProject, type FieldProject, type Project } from './api'

type AnyStage = FieldProject['stages'][number]

export function StageTapes({ project }: { project: Project | FieldProject }) {
  return (
    <ul className="stage-tapes">
      {project.stages.map((stage) => (
        <Tape key={stage.id} project={project.id} stage={stage} locked={!isOpen(project.status)} />
      ))}
    </ul>
  )
}

/** O que a trena marcava antes, para quem está puxando não perder a referência. */
export function before(stage: AnyStage, value: number): string {
  const day = stage.progress_updated_at && showDate(stage.progress_updated_at)
  if (value !== stage.progress) return `Estava em ${stage.progress}%${day ? `, em ${day}` : ''}`
  return day ? `Sem mudança desde ${day}` : 'Ainda não começou'
}

function Tape({ project, stage, locked }: { project: string; stage: AnyStage; locked: boolean }) {
  const queries = useQueryClient()
  const [value, setValue] = useState(stage.progress)
  const [known, setKnown] = useState(stage.progress)
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [failure, setFailure] = useState<string | null>(null)
  // outra pessoa mediu, ou a gravação voltou: a trena vai para o valor do servidor
  if (stage.progress !== known) {
    setKnown(stage.progress)
    setValue(stage.progress)
  }

  // puxou de novo enquanto gravava: vale a última
  const saving = useRef(false)
  const wanted = useRef<number>(null)

  async function save(last: number) {
    wanted.current = last
    if (saving.current || last === stage.progress) return
    saving.current = true
    setState('saving')
    setFailure(null)
    let next: Project | FieldProject | undefined
    try {
      const params = { path: { project_id: project, stage_id: stage.id } }
      let progress: number | null = last
      while (progress !== null) {
        wanted.current = null
        next = await call(
          api.PATCH('/api/v1/projects/{project_id}/stages/{stage_id}/progress', {
            params,
            body: { progress },
          }),
        )
        progress = wanted.current
      }
      setState('saved')
      await keepProject(queries, next!)
    } catch (error) {
      setState('idle')
      setValue(stage.progress)
      setFailure(messageFor(error))
      // o que entrou antes da falha é o que o servidor tem: a trena vai para lá
      if (next) await keepProject(queries, next)
    }
    saving.current = false
  }

  return (
    <li>
      <h3 className="text-title-3">{stage.name}</h3>
      {stage.due_on && (
        <p className={stage.overdue ? 'status status-danger' : 'text-caption num'}>
          {stage.overdue && <Icon name="atencao" />}
          {stage.overdue
            ? `Venceu em ${showDay(stage.due_on)}`
            : `Entrega ${showDay(stage.due_on)}`}
        </p>
      )}
      <PullRuler
        label={`Progresso de ${stage.name}`}
        value={value}
        disabled={locked}
        onChange={(next) => {
          setValue(next)
          setState((old) => (old === 'saving' ? old : 'idle'))
          setFailure(null)
        }}
        onRelease={(last) => void save(last)}
      />
      <p className="tape-state num">
        <span>{before(stage, value)}</span>
        <span role="status">
          {state === 'saving' ? 'Salvando…' : state === 'saved' ? 'Salvo' : ''}
        </span>
      </p>
      {failure && <Notice tone="danger">{failure}</Notice>}
    </li>
  )
}

/**
 * Hoje, composição B (docs/telas/hoje.md): cada etapa com a trena dela e quem trabalhou nela, e um
 * só "Salvar o dia". É a tela do campo; o escritório chega a ela pela obra. Nenhum valor passa aqui.
 */
import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError, call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import { addDays, showDay, showTime, useToday } from '../../lib/dates'
import { messageFor } from '../../lib/messages'
import type { Me } from '../../lib/session'
import { Dialog } from '../../ui/Dialog'
import { Failure, Loading, Notice } from '../../ui/feedback'
import { Field, Select } from '../../ui/Field'
import { Icon } from '../../ui/icons'
import { LeaveGuard } from '../../ui/LeaveGuard'
import { Page } from '../../ui/Page'
import { Empty, useFilters } from '../../ui/Results'
import { PullRuler } from '../../ui/Ruler'
import {
  isOpen,
  keepProject,
  projectQuery,
  projectsQuery,
  type FieldProject,
  type Project,
} from '../projects/api'
import { before } from '../projects/StageTapes'
import { dayQuery, days, logsChanged, type DaySheet } from './api'
import { keyOf, LIMIT, logsOf, NAMES, readDay, SAID, written, type Marks } from './day'
import './today.css'

const FIELD_DAYS_BACK = 7

type AnyProject = Project | FieldProject
type Stage = FieldProject['stages'][number]

export function TodayPage({ me }: { me: Me }) {
  const field = me.organization?.role === 'field'
  const filters = useFilters()
  const projects = useQuery(projectsQuery({ status: 'open', page_size: 100 }))
  const items = projects.data?.items ?? []
  // a folha aberta não troca de obra porque a lista recarregou, nem de dia com algo por salvar
  const [start, setStart] = useState<string>()
  const first = items.find((item) => item.status === 'active') ?? items[0]
  if (!start && first) setStart(first.id)
  const today = useToday()
  const [dirty, setDirty] = useState(false)
  const [opened, setOpened] = useState(today)
  if (!dirty && opened !== today) setOpened(today)
  const day = filters.get('dia') || opened
  const wanted = filters.get('obra')
  const id = wanted || start
  const project = useQuery({ ...projectQuery(id ?? ''), enabled: Boolean(id) })
  const sheet = useQuery({ ...dayQuery(id ?? '', day), enabled: Boolean(id) })
  const loaded = project.data && sheet.data

  const title = day === today ? 'Hoje' : `Dia ${showDay(day)}`
  const back =
    !field && wanted ? { to: `/obras/${wanted}/diarias`, label: 'Diárias da obra' } : undefined
  const head = id && (
    <div className="day-controls">
      <Field
        label="Dia"
        type="date"
        value={day}
        min={field ? addDays(today, -FIELD_DAYS_BACK) : undefined}
        max={today}
        // apagar a data não é escolher outra
        onChange={(event) => {
          const next = event.target.value
          if (next) filters.set({ dia: next === today ? '' : next })
        }}
      />
      {items.length > 1 ? (
        <Select
          label="Obra"
          value={id}
          onChange={(event) => filters.set({ obra: event.target.value })}
        >
          {!items.some((item) => item.id === id) && (
            <option value={id}>{project.data?.name ?? 'Esta obra'}</option>
          )}
          {items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </Select>
      ) : (
        <p className="day-work-name">{project.data?.name ?? items[0]?.name}</p>
      )}
    </div>
  )

  if (loaded && takesWork(project.data)) {
    // outra obra ou outro dia é outra folha, com as marcas dela
    return (
      <DaySheetForm
        key={`${id} ${day}`}
        title={title}
        back={back}
        head={head}
        project={project.data}
        sheet={sheet.data}
        day={day}
        isToday={day === today}
        onDirty={setDirty}
      />
    )
  }
  const failed = [projects, project, sheet].find((query) => query.isError && !query.data)
  return (
    <Page title={title} back={back} head={head}>
      {failed ? (
        <Failure error={failed.error} retry={() => void failed.refetch()} />
      ) : projects.data && !id ? (
        <Empty title="Nenhuma obra para você ainda">
          Peça a quem cuida das obras para liberar o seu acesso. Ela aparece aqui na hora.
        </Empty>
      ) : loaded ? (
        <NoWork project={project.data} />
      ) : (
        <Loading />
      )}
    </Page>
  )
}

const takesWork = (project: AnyProject) => isOpen(project.status) && project.status !== 'paused'

function NoWork({ project }: { project: AnyProject }) {
  const paused = project.status === 'paused'
  return (
    <Empty
      title={
        paused
          ? 'Esta obra não recebe diária enquanto estiver pausada'
          : 'Esta obra já foi encerrada'
      }
    >
      Se a equipe trabalhou hoje, fale com quem cuida da obra.
    </Empty>
  )
}

/** Sem etapa: a obra inteira, para quando ela não foi dividida ou há diária assim. */
const WHOLE = { id: null, name: 'Obra inteira' } as const

function DaySheetForm({
  title,
  back,
  head,
  project,
  sheet,
  day,
  isToday,
  onDirty,
}: {
  title: string
  back: { to: string; label: string } | undefined
  head: React.ReactNode
  project: AnyProject
  sheet: DaySheet
  day: string
  isToday: boolean
  onDirty: (dirty: boolean) => void
}) {
  const queries = useQueryClient()
  const [marks, setMarks] = useState<Marks>({})
  const [moved, setMoved] = useState<Record<string, number>>({})
  const [called, setCalled] = useState<string[]>([])
  const [adding, setAdding] = useState(false)
  const [state, setState] = useState<'idle' | 'saving'>('idle')
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [failure, setFailure] = useState<React.ReactNode>(null)
  const { stages } = project
  const [opened, setOpened] = useState<string | null>(
    () => (stages.find((stage) => stage.progress < 100) ?? stages[0])?.id ?? null,
  )

  const read = readDay(sheet, marks)
  // só o que difere do que está salvo: é isso que falta mandar
  const marked = pick(marks, (key, value) => !read.same(key, value))
  const pulled = pick(moved, (id, value) => progressOf(stages, id) !== value)
  const crew = sheet.workers.filter(
    (worker) => worker.assigned || read.total(worker.id) > 0 || called.includes(worker.id),
  )
  const others = sheet.workers.filter((worker) => !crew.includes(worker))
  const loose = stages.length === 0 || sheet.logs.some((log) => log.stage_id === null)
  const places = [...stages, ...(loose ? [WHOLE] : [])]
  const dirty = size(marked) + size(pulled) > 0
  useEffect(() => {
    onDirty(dirty)
    return () => onDirty(false)
  }, [dirty, onDirty])

  /** Voltar ao que já estava salvo desfaz a marca, a não ser que ela já esteja a caminho. */
  const keeps = (same: boolean) => state === 'saving' || !same

  function mark(worker: string, stage: string | null, value: number) {
    const key = keyOf(worker, stage)
    const kept = keeps(read.same(key, value))
    setSavedAt(null)
    setMarks((old) => (kept ? { ...old, [key]: value } : without(old, key)))
  }

  function move(stage: Stage, value: number) {
    const kept = keeps(value === stage.progress)
    setSavedAt(null)
    setMoved((old) => (kept ? { ...old, [stage.id]: value } : without(old, stage.id)))
  }

  /** Dois envios, um botão: o que falhar continua marcado, e o botão manda só ele. */
  async function save(): Promise<boolean> {
    setState('saving')
    setFailure(null)
    const lost: { what: string; error: unknown }[] = []
    if (size(marked) > 0) {
      try {
        const next = await call(
          api.POST('/api/v1/work-logs/batch', {
            body: { project_id: project.id, work_date: day, logs: logsOf(marked) },
          }),
        )
        queries.setQueryData(dayQuery(project.id, day).queryKey, next)
        setMarks((now) => pick(now, (key, value) => marked[key] !== value))
        await logsChanged(queries)
      } catch (error) {
        lost.push({ what: 'as diárias não foram salvas', error })
      }
    }
    for (const [stage_id, progress] of Object.entries(pulled)) {
      const params = { path: { project_id: project.id, stage_id } }
      try {
        const next = await call(
          api.PATCH('/api/v1/projects/{project_id}/stages/{stage_id}/progress', {
            params,
            body: { progress },
          }),
        )
        await keepProject(queries, next)
        setMoved((now) => (now[stage_id] === progress ? without(now, stage_id) : now))
      } catch (error) {
        const name = stages.find((stage) => stage.id === stage_id)?.name
        lost.push({ what: `o progresso de ${name} não foi salvo`, error })
      }
    }
    setState('idle')
    if (lost.length > 0) setFailure(<Lost lost={lost} />)
    else setSavedAt(new Date().toISOString())
    return lost.length === 0
  }

  return (
    <Page
      title={title}
      back={back}
      head={head}
      foot={
        <SaveBar
          text={summary(read.whole, pulled, stages)}
          empty={read.whole === 0}
          dirty={dirty}
          saving={state === 'saving'}
          savedAt={savedAt}
          onSave={() => void save()}
        />
      }
    >
      {failure && (
        <div className="day-failure">
          <Notice tone="danger">{failure}</Notice>
        </div>
      )}
      <section aria-labelledby="h-etapas">
        <h2 id="h-etapas" className="text-title-2">
          {stages.length > 0 ? 'Em que etapa vocês trabalharam?' : 'Quem trabalhou?'}
        </h2>
        {!isToday && stages.length > 0 && <p className="hint">O progresso é sempre o de hoje.</p>}
        <div className="day-folds">
          {places.map((place) => {
            const stage = 'progress' in place ? place : null
            const progress = stage && (moved[stage.id] ?? stage.progress)
            const inPlace = crew.map((worker) => read.cell(worker.id, place.id).value)
            return (
              <details
                key={place.id ?? 'obra'}
                className="day-fold"
                role="group"
                open={opened === place.id}
              >
                <summary
                  onClick={(event) => {
                    event.preventDefault()
                    setOpened(opened === place.id ? '' : place.id)
                  }}
                >
                  <span>
                    <span className="text-title-3">{place.name}</span>
                    <br />
                    <span className="text-caption">{teamText(inPlace)}</span>
                  </span>
                  <b className="text-figure-2">{progress !== null && `${progress}%`}</b>
                  <Icon name="abrir" />
                </summary>
                <div className="day-fold-body">
                  {stage && progress !== null && isToday && (
                    <div className="tape">
                      <PullRuler
                        label={`Progresso de ${stage.name}`}
                        value={progress}
                        onChange={(value) => move(stage, value)}
                      />
                      <p className="text-caption num">{before(stage, progress)}</p>
                    </div>
                  )}
                  <h3 className="text-title-3">Quem trabalhou aqui</h3>
                  {crew.length === 0 ? (
                    <p className="crew-empty">
                      Ninguém foi atribuído a esta obra. Adicione quem trabalhou.
                    </p>
                  ) : (
                    <ul className="crew-list">
                      {crew.map((worker) => (
                        <Person
                          key={worker.id}
                          worker={worker}
                          place={place}
                          read={read}
                          isToday={isToday}
                          onMark={(value) => mark(worker.id, place.id, value)}
                        />
                      ))}
                    </ul>
                  )}
                </div>
              </details>
            )
          })}
        </div>
        <button
          type="button"
          className="button button-quiet add-button"
          onClick={() => setAdding(true)}
        >
          <Icon name="somar" /> Adicionar profissional
        </button>
      </section>
      {adding && (
        <OthersDialog
          others={others}
          onClose={() => setAdding(false)}
          onPick={(id) => setCalled((old) => [...old, id])}
        />
      )}
      <LeaveGuard dirty={dirty} what="Este dia tem marcas" onSave={save} />
    </Page>
  )
}

type Numbers = Record<string, number>
const size = (record: Numbers) => Object.keys(record).length
const pick = (record: Numbers, keep: (key: string, value: number) => boolean): Numbers =>
  Object.fromEntries(Object.entries(record).filter(([key, value]) => keep(key, value)))
const without = (record: Numbers, key: string) => pick(record, (name) => name !== key)
const progressOf = (stages: Stage[], id: string) =>
  stages.find((stage) => stage.id === id)?.progress

const count = (halves: number) => days(halves / 2)

function teamText(values: number[]): string {
  const people = values.filter((value) => value > 0).length
  if (people === 0) return 'Ninguém marcado'
  const sum = values.reduce((whole, value) => whole + value, 0)
  return `${people} ${people === 1 ? 'pessoa' : 'pessoas'}, ${count(sum)}`
}

/** "2,5 diárias e Alvenaria em 45%" */
function summary(whole: number, moved: Record<string, number>, stages: Stage[]): string {
  const parts = [
    whole > 0 && count(whole),
    ...stages
      .filter((stage) => stage.id in moved)
      .map((stage) => `${stage.name} em ${moved[stage.id]}%`),
  ].filter((part) => typeof part === 'string')
  if (parts.length < 2) return parts[0] ?? 'Nada marcado ainda'
  return `${parts.slice(0, -1).join(', ')} e ${parts.at(-1)}`
}

function Lost({ lost }: { lost: { what: string; error: unknown }[] }) {
  const offline = lost.every(({ error }) => error instanceof ApiError && error.code === 'network')
  const what = lost.map((item) => item.what).join('; ')
  return (
    <>
      <strong>{offline ? `Sem conexão: ${what}.` : `Atenção: ${what}.`}</strong>{' '}
      {!offline && `${[...new Set(lost.map(({ error }) => messageFor(error)))].join(' ')} `}O que
      você marcou continua aqui.
      {offline && ' Quando a internet voltar, salve de novo.'}
    </>
  )
}

function SaveBar({
  text,
  empty,
  dirty,
  saving,
  savedAt,
  onSave,
}: {
  text: string
  empty: boolean
  dirty: boolean
  saving: boolean
  savedAt: string | null
  onSave: () => void
}) {
  const saved = !dirty && savedAt !== null
  return (
    <div className="save-bar">
      <p role="status" className={saved ? 'is-saved' : undefined}>
        {saved ? (
          <>
            <Icon name="feito" /> <span>Salvo às {showTime(savedAt)}</span>
          </>
        ) : dirty || empty ? (
          text
        ) : (
          // o que já estava no dia quando a tela abriu
          `${text} já ${text.includes('diárias') ? 'salvas' : 'salva'}`
        )}
      </p>
      <button
        type="button"
        className="button"
        disabled={!dirty || saving}
        aria-busy={saving || undefined}
        onClick={onSave}
      >
        {saving ? 'Salvando…' : saved ? 'Tudo salvo' : 'Salvar o dia'}
      </button>
    </div>
  )
}

function Person({
  worker,
  place,
  read,
  isToday,
  onMark,
}: {
  worker: DaySheet['workers'][number]
  place: { id: string | null; name: string }
  read: ReturnType<typeof readDay>
  isToday: boolean
  onMark: (value: number) => void
}) {
  const { value, closed, editable } = read.cell(worker.id, place.id)
  const total = read.total(worker.id)
  const elsewhere = Math.round(Number(worker.elsewhere) * 2)
  const inOthers = total - value
  const full = total >= LIMIT
  const when = isToday ? 'hoje' : 'neste dia'
  return (
    <li className="crew-row">
      <div className="crew-name">
        <b>{worker.name}</b>
        {(worker.role_note ?? worker.trade) && (
          <span className="text-caption">{worker.role_note ?? worker.trade}</span>
        )}
        {inOthers > 0 && (
          <span className="text-caption">{`Tem ${written(inOthers)} em outra etapa ${when}`}</span>
        )}
        {full && editable && (
          <span className="text-caption">Uma diária e meia é o máximo por dia nesta obra</span>
        )}
      </div>
      {editable ? (
        <div
          className="stepper"
          role="group"
          aria-label={`${worker.name} em ${place.name}: ${SAID[value]}`}
        >
          <button
            type="button"
            className="step"
            disabled={value === 0}
            aria-label={`Tirar meia diária de ${worker.name}`}
            onClick={() => onMark(value - 1)}
          >
            <Icon name="tirar" />
          </button>
          <b className="text-figure-2" aria-hidden="true" data-none={value === 0}>
            {NAMES[value]}
          </b>
          <button
            type="button"
            className="step"
            disabled={full}
            aria-label={`Somar meia diária a ${worker.name}`}
            onClick={() => onMark(value + 1)}
          >
            <Icon name="somar" />
          </button>
        </div>
      ) : (
        <div className="crew-fixed">
          <b className="text-figure-2">{NAMES[value]}</b>
          <span className="text-caption">{closed ? 'Fechada' : 'Registrada por outra pessoa'}</span>
        </div>
      )}
      {elsewhere > 0 && total > 0 && total + elsewhere > LIMIT && (
        <p className="day-warning">
          <Icon name="atencao" />
          <span>
            {`Já tem ${SAID[elsewhere] ?? count(elsewhere)} ${when} em outra obra: com esta, passa de uma e meia.`}
          </span>
        </p>
      )}
    </li>
  )
}

const MANY = 8

function OthersDialog({
  others,
  onClose,
  onPick,
}: {
  others: DaySheet['workers']
  onClose: () => void
  onPick: (id: string) => void
}) {
  const [text, setText] = useState('')
  const wanted = plain(text)
  const found = others.filter((worker) => plain(`${worker.name} ${worker.trade}`).includes(wanted))
  return (
    <Dialog title="Quem mais trabalhou?" onClose={onClose}>
      {(leave) => (
        <>
          {others.length > MANY && (
            <Field
              label="Buscar pelo nome"
              type="search"
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          )}
          {others.length === 0 ? (
            <p>Todos os profissionais da empresa já estão na lista.</p>
          ) : (
            <ul className="picks">
              {found.map((worker) => (
                <li key={worker.id}>
                  <button
                    type="button"
                    className="pick"
                    onClick={() => {
                      onPick(worker.id)
                      leave()
                    }}
                  >
                    <span>
                      <b>{worker.name}</b>
                      <span className="text-caption">{worker.trade}</span>
                    </span>
                    <Icon name="somar" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="form-actions">
            <button type="button" className="button button-secondary" onClick={leave}>
              Voltar
            </button>
          </div>
        </>
      )}
    </Dialog>
  )
}

/** Sem acento e sem maiúscula, para achar "joao". */
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .toLowerCase()
    .trim()

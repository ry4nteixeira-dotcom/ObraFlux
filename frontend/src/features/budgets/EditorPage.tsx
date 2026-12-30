/**
 * Editor de orçamento, composição B (docs/telas/editor-orcamento.md): a moldura mostra o preço
 * dividido em custo e lucro; na folha, uma etapa aberta por vez, e cada item num painel.
 */
import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import { ApiError, call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import { showDate, showDay, showTime, todayHere } from '../../lib/dates'
import { messageFor } from '../../lib/messages'
import { reais, show } from '../../lib/money'
import { Dialog } from '../../ui/Dialog'
import { Failure, Loading, Notice } from '../../ui/feedback'
import { Icon } from '../../ui/icons'
import { LeaveGuard } from '../../ui/LeaveGuard'
import { useTitle } from '../../ui/Page'
import { Toast } from '../../ui/Toast'
import { GenerateReceivables } from '../finance/GenerateReceivables'
import { EmailBanner } from '../identity/EmailBanner'
import { projectQuery } from '../projects/api'
import { StartProject } from '../projects/StartProject'
import { budgetQuery, statusOf } from './api'
import { KINDS, numberOf } from './BudgetRows'
import { DataDialog } from './DataDialog'
import {
  bodyOf,
  calculate,
  change,
  draftOf,
  missing,
  type Budget,
  type Line,
  type Stage,
  type Totals,
} from './draft'
import { Fresh } from './Fresh'
import { ItemDrawer } from './ItemDrawer'
import { Money } from './Money'
import { SentPanel, useProposalEmail } from './SentPanel'
import './editor.css'

const LIST = '/orcamentos'

export function EditorPage() {
  const id = useParams().id!
  // sempre do servidor ao abrir, e nunca trocado por baixo de quem está editando
  const budget = useQuery({
    ...budgetQuery(id),
    gcTime: 0,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  })
  useTitle(budget.data?.title ?? 'Orçamento')
  if (budget.data) return <Editor key={id} budget={budget.data} />
  return (
    <Frame title="Orçamento">
      {budget.isError ? (
        <Failure error={budget.error} retry={() => void budget.refetch()} />
      ) : (
        <Loading />
      )}
    </Frame>
  )
}

function Frame({
  title,
  head,
  addendumOf,
  children,
}: {
  title: string
  head?: ReactNode
  /** A obra de um aditivo: é para os aditivos dela que se volta. */
  addendumOf?: string
  children: ReactNode
}) {
  return (
    <>
      <div className="editor-head on-frame">
        {addendumOf ? (
          <Link className="back-link" to={`/obras/${addendumOf}/aditivos`} viewTransition>
            <Icon name="voltar" /> Aditivos da obra
          </Link>
        ) : (
          <Link className="back-link" to={LIST} viewTransition>
            <Icon name="voltar" /> Orçamentos
          </Link>
        )}
        <h1 className="text-title-1">{title}</h1>
        {head}
      </div>
      <main id="conteudo" className="paper on-surface">
        <div>
          <EmailBanner />
          {children}
        </div>
      </main>
    </>
  )
}

type Asking = 'data' | 'send' | 'delete' | { conflict: Budget }

function Editor({ budget }: { budget: Budget }) {
  const queries = useQueryClient()
  const navigate = useNavigate()
  const [draft, edit] = useReducer(change, budget, draftOf)
  const [saved, setSaved] = useState(draft)
  // a versão que a pessoa abriu ou salvou: é ela que o servidor confere (RF-06)
  const [version, setVersion] = useState(budget.lock_version)
  const [busy, setBusy] = useState<'saving' | 'sending' | 'other' | null>(null)
  const [failure, setFailure] = useState<ReactNode>(null)
  const [pending, setPending] = useState<string[]>([])
  const [asking, setAsking] = useState<Asking | null>(null)
  // quem está saindo só fecha a si mesmo: a pessoa pode já ter aberto outro
  const closeAsking = () => setAsking((now) => (now === asking ? null : now))
  const [openStage, setOpenStage] = useState(draft.stages[0]?.id ?? null)
  const [openItem, setOpenItem] = useState<string | null>(null)
  const [toast, setToast] = useState<{ key: number; text: string; undo: () => void } | null>(null)
  const opener = useRef<string>(null)
  const email = useProposalEmail(budget.id)
  const [emailNow, setEmailNow] = useState(true)

  const locked = budget.status !== 'draft'
  const addendum = budget.kind !== 'contract'
  const suppression = budget.kind === 'suppression'
  // a supressão escolhe entre as etapas que a obra tem hoje
  const project = useQuery({
    ...projectQuery(budget.project?.id ?? ''),
    enabled: suppression && !locked,
  })
  const dirty = !locked && draft !== saved
  const totals = calculate(draft)
  const path = { budget_id: budget.id }

  const store = (next: Budget) => queries.setQueryData(budgetQuery(next.id).queryKey, next)
  const forgetLists = () =>
    queries.invalidateQueries({ queryKey: ['budgets', 'list'], refetchType: 'none' })

  async function attempt(kind: 'saving' | 'sending' | 'other', run: () => Promise<void>) {
    setBusy(kind)
    setFailure(null)
    try {
      await run()
      return true
    } catch (error) {
      if (error instanceof ApiError && error.code === 'stale_version') {
        await showConflict()
      } else if (error instanceof ApiError && error.code === 'network') {
        setFailure(
          <>
            <strong>Não foi possível salvar.</strong> O que você digitou continua aqui. Confira a
            conexão e salve de novo.
          </>,
        )
      } else {
        setFailure(messageFor(error))
      }
      return false
    } finally {
      setBusy(null)
    }
  }

  async function showConflict() {
    try {
      const { queryFn } = budgetQuery(budget.id)
      setAsking({ conflict: await queryFn({ signal: new AbortController().signal }) })
    } catch (error) {
      setFailure(messageFor(error))
    }
  }

  /** Grava o rascunho como está agora e devolve a versão nova. */
  async function write(): Promise<number> {
    const sent = draft
    const next = await call(
      api.PUT('/api/v1/budgets/{budget_id}', { params: { path }, body: bodyOf(sent, version) }),
    )
    setSaved(sent)
    setVersion(next.lock_version)
    store(next)
    await forgetLists()
    return next.lock_version
  }

  /** Um número que não se entende não vai para o servidor: abre o item que o tem. */
  function refuseInvalid(): boolean {
    if (!totals.invalid) return false
    setFailure('Há item com quantidade ou custo que não se entende. Corrija antes de salvar.')
    showItem(totals.invalid)
    return true
  }

  const save = () =>
    refuseInvalid() ? Promise.resolve(false) : attempt('saving', async () => void (await write()))

  async function askToSend() {
    const lacking = missing(draft, totals, todayHere())
    setPending(lacking)
    if (lacking.length > 0) return
    // o e-mail do diálogo é o do cliente salvo: trocado o cliente, grava antes de perguntar
    if (draft.client.id !== budget.client.id && !(await save())) return
    setAsking('send')
  }

  const send = () =>
    attempt('sending', async () => {
      const lock_version = dirty ? await write() : version
      store(
        await call(
          api.POST('/api/v1/budgets/{budget_id}/send', {
            params: { path },
            body: { lock_version },
          }),
        ),
      )
      setOpenItem(null)
      setAsking(null)
      await forgetLists()
      if (emailNow && budget.client.email) void email.sendProposal(null)
    })

  const goTo = async (next: Budget) => {
    await forgetLists()
    await navigate(`${LIST}/${next.id}`, { viewTransition: true })
  }
  const revise = () =>
    attempt('other', async () =>
      goTo(await call(api.POST('/api/v1/budgets/{budget_id}/revise', { params: { path } }))),
    )
  const duplicate = () =>
    attempt('other', async () =>
      goTo(
        await call(
          api.POST('/api/v1/budgets/{budget_id}/duplicate', { params: { path }, body: {} }),
        ),
      ),
    )
  const remove = () =>
    attempt('other', async () => {
      await call(api.DELETE('/api/v1/budgets/{budget_id}', { params: { path } }))
      // não há mais o que salvar; a tela precisa saber disso antes de trocar, para não perguntar
      flushSync(() => setSaved(draft))
      await forgetLists()
      const back = addendum ? `/obras/${budget.project!.id}/aditivos` : LIST
      await navigate(back, { replace: true, viewTransition: true })
    })

  // ---- etapas e itens ----

  const items = draft.stages.flatMap((stage) => stage.items.map((line) => ({ stage, line })))
  const current = items.findIndex(({ line }) => line.id === openItem)

  function showItem(id: string) {
    setOpenItem(id)
    const owner = draft.stages.find((stage) => stage.items.some((line) => line.id === id))
    if (owner) setOpenStage(owner.id)
  }

  function addItem(stage: string, after?: string) {
    const id = crypto.randomUUID()
    edit({ type: 'item.add', stage, id, after })
    setOpenItem(id)
  }

  function addStage() {
    const id = crypto.randomUUID()
    edit({ type: 'stage.add', id })
    setOpenStage(id)
  }

  function closeItem() {
    const id = openItem
    setOpenItem(null)
    // o foco volta para a linha do item, e não para o começo da página
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(`[data-item="${opener.current ?? id}"]`)?.focus(),
    )
  }

  const undoable = (text: string, undo: () => void) =>
    setToast((old) => ({ key: (old?.key ?? 0) + 1, text, undo }))

  function removeItem(stage: Stage, line: Line) {
    const index = stage.items.indexOf(line)
    edit({ type: 'item.remove', id: line.id })
    setOpenItem(null)
    undoable(`${line.description.trim() || 'Item'} saiu do orçamento.`, () =>
      edit({ type: 'item.insert', stage: stage.id, index, line }),
    )
  }

  function removeStage(stage: Stage) {
    const index = draft.stages.indexOf(stage)
    edit({ type: 'stage.remove', id: stage.id })
    undoable(`${stage.name.trim() || 'Etapa'} saiu do orçamento.`, () => {
      edit({ type: 'stage.insert', index, stage })
      setOpenStage(stage.id)
    })
  }

  const status = statusOf(budget)
  const newest = budget.revisions[0]!
  const facts = (
    <div className="editor-meta">
      <dl className="editor-facts">
        <div>
          <dt>Cliente</dt>
          <dd>{draft.client.name}</dd>
        </div>
        <div className="is-detail">
          <dt>{KINDS[budget.kind]}</dt>
          <dd>{numberOf(budget)}</dd>
        </div>
        <div className="is-detail">
          <dt>Vale até</dt>
          <dd>{draft.validUntil ? showDay(draft.validUntil) : 'sem data'}</dd>
        </div>
        <div>
          <dt className="sr-only">Situação</dt>
          <dd>
            <span role="status">
              {budget.status === 'sent' && !budget.expired
                ? `Enviado em ${showDate(budget.sent_at!)}` // a validade já está ao lado
                : locked
                  ? status.label
                  : dirty
                    ? 'Alterações não salvas'
                    : `Salvo às ${showTime(budget.updated_at)}`}
            </span>
          </dd>
        </div>
      </dl>
      {!locked && (
        <button type="button" className="link-button" onClick={() => setAsking('data')}>
          Dados da proposta
        </button>
      )}
    </div>
  )

  return (
    <>
      <Frame
        title={draft.title}
        addendumOf={addendum ? budget.project?.id : undefined}
        head={
          <>
            <div className="editor-actions">
              {budget.status === 'draft' && (
                <>
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={busy !== null || !dirty}
                    onClick={() => void save()}
                  >
                    {busy === 'saving' ? 'Salvando…' : 'Salvar'}
                  </button>
                  <button
                    type="button"
                    className="button"
                    disabled={busy !== null}
                    onClick={() => void askToSend()}
                  >
                    Enviar proposta
                  </button>
                </>
              )}
              {(budget.status === 'sent' || budget.status === 'rejected') && (
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={busy !== null}
                  onClick={() => void revise()}
                >
                  Criar revisão
                </button>
              )}
              <GenerateReceivables budget={budget} />
              <StartProject budget={budget} />
              {budget.status === 'superseded' && (
                <Link className="button" to={`${LIST}/${newest.id}`} viewTransition>
                  Abrir a revisão {newest.revision}
                </Link>
              )}
            </div>
            {facts}
            <Money
              draft={draft}
              totals={totals}
              locked={locked}
              onRate={(type, value) => edit({ type, value })}
            />
          </>
        }
      >
        <div className="editor-notices">
          {failure && <Notice tone="danger">{failure}</Notice>}
          {pending.length > 0 && (
            <Notice tone="danger">
              <strong>Falta pouco para enviar.</strong>
              <ul>
                {pending.map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            </Notice>
          )}
          <Situation budget={budget} />
        </div>
        {locked && (
          <SentPanel
            budget={budget}
            email={email}
            onDecided={(next) => {
              store(next)
              void forgetLists()
              // o aditivo aceito mudou o contrato e as etapas da obra
              if (next.project) void queries.invalidateQueries({ queryKey: ['projects'] })
            }}
          />
        )}
        {draft.stages.length === 0 && !locked && (
          <div className="empty">
            <h2 className="text-title-3">
              {suppression ? 'O que sai da obra?' : 'Comece pela primeira etapa'}
            </h2>
            <p>
              {suppression
                ? 'Escolha a etapa e liste o que deixa de ser feito, com o custo de cada item.'
                : 'Divida o serviço como a obra vai andar: demolição, alvenaria, pintura. As etapas do orçamento viram as etapas da obra.'}
            </p>
            <button type="button" className="button" onClick={addStage}>
              Adicionar etapa
            </button>
          </div>
        )}
        {draft.stages.length > 0 && (
          <section className="section" aria-label="Etapas">
            <div className="folds">
              {draft.stages.map((stage) => (
                <Fold
                  key={stage.id}
                  stage={stage}
                  totals={totals}
                  locked={locked}
                  open={openStage === stage.id}
                  openItem={openItem}
                  onToggle={() => setOpenStage(openStage === stage.id ? null : stage.id)}
                  onRename={(name) => edit({ type: 'stage.name', id: stage.id, name })}
                  targets={suppression ? (project.data?.stages ?? []) : null}
                  onTarget={({ id, name }) =>
                    edit({ type: 'stage.target', id: stage.id, target: id, name })
                  }
                  onRemove={() => removeStage(stage)}
                  onAdd={() => addItem(stage.id)}
                  onOpen={(id) => {
                    opener.current = id
                    setOpenItem(id)
                  }}
                />
              ))}
            </div>
            {!locked && (
              <button
                type="button"
                className="button button-secondary add-stage"
                onClick={addStage}
              >
                Adicionar etapa
              </button>
            )}
          </section>
        )}
        {locked && draft.terms && (
          <section className="section stack" aria-labelledby="condicoes">
            <h2 className="text-title-2" id="condicoes">
              Condições
            </h2>
            <p className="notes">{draft.terms}</p>
          </section>
        )}
        <Rest
          budget={budget}
          busy={busy !== null}
          onDuplicate={() => void duplicate()}
          onDelete={() => setAsking('delete')}
        />
      </Frame>

      {current >= 0 && !locked && (
        <ItemDrawer
          line={items[current]!.line}
          place={`${items[current]!.stage.name.trim() || 'Etapa sem nome'}, item ${
            items[current]!.stage.items.indexOf(items[current]!.line) + 1
          } de ${items[current]!.stage.items.length}`}
          totals={totals}
          hasPrevious={current > 0}
          hasNext={current < items.length - 1}
          onChange={(changes) => edit({ type: 'item.change', id: openItem!, changes })}
          onMove={(step) => showItem(items[current + step]!.line.id)}
          onAdd={() => addItem(items[current]!.stage.id, openItem!)}
          onRemove={() => removeItem(items[current]!.stage, items[current]!.line)}
          onClose={closeItem}
        />
      )}
      {toast && (
        <Toast key={toast.key} undo={toast.undo} onLeave={() => setToast(null)}>
          <Icon name="lixeira" />
          <span>{toast.text}</span>
        </Toast>
      )}

      {asking === 'data' && (
        <DataDialog
          draft={draft}
          onClose={closeAsking}
          onUse={(data) => edit({ type: 'data', data })}
        />
      )}
      {asking === 'send' && (
        <Dialog title={`Enviar a proposta para ${draft.client.name}?`} onClose={closeAsking}>
          {(leave) => (
            <>
              {failure && <Notice tone="danger">{failure}</Notice>}
              <p>
                O cliente vê só descrição, quantidade e preço. Depois de enviado, o orçamento não
                muda mais: para alterar, crie uma revisão.
              </p>
              {budget.client.email ? (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={emailNow}
                    onChange={(event) => setEmailNow(event.target.checked)}
                  />
                  <span>Mandar agora por e-mail para {budget.client.email}</span>
                </label>
              ) : (
                <p>Depois de enviar, copie o link e mande por onde preferir.</p>
              )}
              <div className="form-actions">
                <button
                  type="button"
                  className="button"
                  disabled={busy !== null}
                  onClick={() => void send()}
                >
                  {busy === 'sending' ? 'Enviando…' : 'Enviar proposta'}
                </button>
                <button type="button" className="button button-secondary" onClick={leave}>
                  Voltar
                </button>
              </div>
            </>
          )}
        </Dialog>
      )}
      {asking === 'delete' && (
        <Dialog title="Excluir este rascunho?" onClose={closeAsking}>
          {(leave) => (
            <>
              {failure && <Notice tone="danger">{failure}</Notice>}
              <p>
                O orçamento {budget.number}, {draft.title}, some da lista. Não dá para desfazer.
              </p>
              <div className="form-actions">
                <button
                  type="button"
                  className="button button-danger"
                  disabled={busy !== null}
                  onClick={() => void remove()}
                >
                  Excluir rascunho
                </button>
                <button type="button" className="button button-secondary" onClick={leave}>
                  Manter rascunho
                </button>
              </div>
            </>
          )}
        </Dialog>
      )}
      {typeof asking === 'object' && asking && (
        <ConflictDialog
          theirs={asking.conflict}
          onClose={closeAsking}
          onLoad={() => {
            const theirs = asking.conflict
            const next = draftOf(theirs)
            edit({ type: 'load', draft: next })
            setSaved(next)
            setVersion(theirs.lock_version)
            setOpenItem(null)
            store(theirs)
          }}
        />
      )}
      <LeaveGuard dirty={dirty} what="Este orçamento tem alterações" onSave={save} />
    </>
  )
}

/** Por que não dá para editar, e o que fazer. */
function Situation({ budget }: { budget: Budget }) {
  if (budget.status === 'draft') {
    if (budget.kind === 'contract') return null
    return (
      <Notice>
        {budget.kind === 'suppression' ? 'Supressão' : 'Aditivo'} da obra {budget.project?.name}. O
        contrato só muda quando {budget.client.name} aceitar.
      </Notice>
    )
  }
  const sent = budget.sent_at ? ` em ${showDate(budget.sent_at)}` : ''
  const text = budget.expired
    ? `A proposta venceu em ${showDay(budget.valid_until!)} sem resposta. Para mandar de novo, crie uma revisão.`
    : {
        sent: `Proposta enviada${sent}, esperando a resposta de ${budget.client.name}. Para mudar algum valor, crie uma revisão: o link antigo avisa que há versão nova.`,
        approved: `${budget.client.name} aceitou esta proposta. Ela não muda mais.`,
        rejected: `${budget.client.name} recusou esta proposta. Uma revisão recomeça a conversa.`,
        superseded: 'Esta revisão foi substituída por outra mais nova. Fica aqui como histórico.',
      }[budget.status]
  const tone = budget.expired ? 'danger' : budget.status === 'approved' ? 'success' : undefined
  return <Notice tone={tone}>{text}</Notice>
}

function Fold({
  stage,
  totals,
  locked,
  open,
  openItem,
  onToggle,
  onRename,
  targets,
  onTarget,
  onRemove,
  onAdd,
  onOpen,
}: {
  stage: Stage
  totals: Totals
  locked: boolean
  open: boolean
  openItem: string | null
  onToggle: () => void
  onRename: (name: string) => void
  /** Na supressão, as etapas da obra para escolher; nos outros, nulo. */
  targets: { id: string; name: string }[] | null
  onTarget: (target: { id: string; name: string }) => void
  onRemove: () => void
  onAdd: () => void
  onOpen: (id: string) => void
}) {
  const own = totals.stages.get(stage.id)!
  const count = stage.items.length
  const name = useRef<HTMLInputElement & HTMLSelectElement>(null)
  // etapa nova começa pelo nome; só ao nascer
  useEffect(() => {
    if (!stage.name && count === 0) name.current?.focus()
  }, [])
  return (
    <details className="fold" open={open}>
      <summary
        onClick={(event) => {
          event.preventDefault()
          onToggle()
        }}
      >
        <Icon name="abrir" />
        <span>
          <span className="text-title-3">{stage.name.trim() || 'Etapa sem nome'}</span>
          <br />
          <span className="text-caption">
            {count} {count === 1 ? 'item' : 'itens'}
          </span>
        </span>
        <span className="fold-value is-cost">
          <span className="text-caption">Custo</span>
          <Fresh>{show(own.cost)}</Fresh>
        </span>
        <span className="fold-value">
          <span className="text-caption">Preço</span>
          <b>
            <Fresh>{show(own.price)}</Fresh>
          </b>
        </span>
      </summary>
      <div className="fold-body">
        {!locked && targets && (
          <label className="control fold-name">
            <span className="field-label">Etapa da obra</span>
            <select
              ref={name}
              className="field"
              value={stage.target ?? ''}
              onChange={(event) =>
                onTarget(targets.find((item) => item.id === event.target.value)!)
              }
            >
              <option value="" disabled>
                De onde sai?
              </option>
              {targets.map((target) => (
                <option key={target.id} value={target.id}>
                  {target.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {!locked && !targets && (
          <label className="control fold-name">
            <span className="field-label">Nome da etapa</span>
            <input
              ref={name}
              className="field"
              maxLength={160}
              value={stage.name}
              placeholder="Alvenaria, pintura, elétrica"
              onChange={(event) => onRename(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || count > 0) return
                event.preventDefault() // senão o Enter entra como texto no item que abre
                onAdd()
              }}
            />
          </label>
        )}
        {count > 0 && (
          <ul className="item-list">
            {stage.items.map((line) => (
              <Item
                key={line.id}
                line={line}
                own={totals.lines.get(line.id)!}
                locked={locked}
                open={openItem === line.id}
                onOpen={() => onOpen(line.id)}
              />
            ))}
          </ul>
        )}
        {!locked && (
          <div className="fold-foot">
            <button type="button" className="button button-quiet add-button" onClick={onAdd}>
              <Icon name="somar" /> Adicionar item
            </button>
            <button type="button" className="button button-quiet is-remove" onClick={onRemove}>
              Excluir etapa
            </button>
          </div>
        )}
      </div>
    </details>
  )
}

function Item({
  line,
  own,
  locked,
  open,
  onOpen,
}: {
  line: Line
  own: { cost: bigint; price: bigint; problem: string }
  locked: boolean
  open: boolean
  onOpen: () => void
}) {
  return (
    <li>
      <button
        type="button"
        className="item-row"
        data-item={line.id}
        data-open={open ? '' : undefined}
        disabled={locked}
        onClick={onOpen}
      >
        <span>{line.description.trim() || 'Item sem descrição'}</span>
        <b>
          <Fresh>{show(own.price)}</Fresh>
        </b>
        <span className="item-sum">
          {line.quantity || '0'} {line.unit} × R${'\u00a0'}
          {line.cost || '0,00'}
        </span>
        {!locked && own.problem && <span className="item-problem">{own.problem}</span>}
      </button>
    </li>
  )
}

function Rest({
  budget,
  busy,
  onDuplicate,
  onDelete,
}: {
  budget: Budget
  busy: boolean
  onDuplicate: () => void
  onDelete: () => void
}) {
  const others = budget.revisions.filter((item) => item.id !== budget.id)
  return (
    <section className="section stack" aria-label="Cópias e revisões">
      {others.length > 0 && (
        <>
          <h2 className="text-title-2">Outras revisões</h2>
          <ul className="list">
            {others.map((item) => (
              <li key={item.id}>
                <Link to={`${LIST}/${item.id}`} viewTransition>
                  Revisão {item.revision}
                </Link>
                <span className="hint">
                  {statusOf({ ...item, expired: false, valid_until: null }).label.split(',')[0]}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="form-actions">
        <button
          type="button"
          className="button button-secondary"
          disabled={busy}
          onClick={onDuplicate}
        >
          Duplicar orçamento
        </button>
        {budget.status === 'draft' && budget.revision === 1 && (
          <button type="button" className="button button-quiet" disabled={busy} onClick={onDelete}>
            Excluir rascunho
          </button>
        )}
      </div>
    </section>
  )
}

function ConflictDialog({
  theirs,
  onClose,
  onLoad,
}: {
  theirs: Budget
  onClose: () => void
  onLoad: () => void
}) {
  return (
    <Dialog
      title={`${theirs.updated_by_name ?? 'Outra pessoa'} salvou antes de você`}
      onClose={onClose}
    >
      {(leave) => (
        <>
          <p>
            Este orçamento mudou às {showTime(theirs.updated_at)}, depois que você abriu, e agora
            está em {reais(theirs.price_total)}. Para continuar, carregue a versão nova. O que você
            digitou aqui não foi salvo.
          </p>
          <div className="form-actions">
            <button
              type="button"
              className="button"
              onClick={() => {
                onLoad()
                leave()
              }}
            >
              Carregar a versão nova
            </button>
            <button type="button" className="button button-secondary" onClick={leave}>
              Voltar e copiar o que digitei
            </button>
          </div>
        </>
      )}
    </Dialog>
  )
}

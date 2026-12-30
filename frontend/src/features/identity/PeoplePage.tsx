/** Pessoas e convites (RF-03; padrões de lista, formulário e diálogo). */
import { useRef, useState } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { ApiError, call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import type { components } from '../../lib/api/schema'
import { useSubmit } from '../../lib/forms'
import { messageFor, ROLE_NAMES } from '../../lib/messages'
import type { Me } from '../../lib/session'
import { Dialog } from '../../ui/Dialog'
import { Failure, Loading, Notice } from '../../ui/feedback'
import { Field, Select } from '../../ui/Field'
import { Icon } from '../../ui/icons'
import { Page } from '../../ui/Page'

type Member = components['schemas']['MemberOut']
type Invitation = components['schemas']['InvitationOut']
type AssignableRole = components['schemas']['InvitationIn']['role']

const PAGE_SIZE = 50
const ASSIGNABLE: AssignableRole[] = ['manager', 'field', 'admin']

const day = new Intl.DateTimeFormat('pt-BR')

export function PeoplePage({ me }: { me: Me }) {
  const client = useQueryClient()
  const [page, setPage] = useState(1)
  const [managing, setManaging] = useState<Member | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const members = useQuery({
    queryKey: ['members', page],
    queryFn: ({ signal }) =>
      call(
        api.GET('/api/v1/members', {
          params: { query: { page, page_size: PAGE_SIZE } },
          signal,
        }),
      ),
    placeholderData: keepPreviousData,
  })

  async function changed(message: string) {
    setDone(message)
    setManaging(null)
    await client.invalidateQueries({ queryKey: ['members'] })
    await client.invalidateQueries({ queryKey: ['me'] })
  }

  return (
    <Page title="Pessoas" description="Quem entra na empresa e o que cada um vê.">
      {done && (
        <div className="banner">
          <Notice tone="success">{done}</Notice>
        </div>
      )}
      <section className="section stack" aria-labelledby="equipe">
        <h2 className="text-title-2" id="equipe">
          Equipe
        </h2>
        {members.isPending && <Loading />}
        {members.isError && <Failure error={members.error} retry={() => void members.refetch()} />}
        {members.data && (
          <>
            <ul className="list">
              {members.data.items.map((person) => (
                <li key={person.id}>
                  <span className="list-main">
                    <span>
                      {person.name}
                      {person.is_you && ' (você)'}
                    </span>
                    <span className="hint">{person.email}</span>
                  </span>
                  <span className="row">
                    <span className="hint">{ROLE_NAMES[person.role]}</span>
                    {person.disabled && (
                      <span className="status status-wait">
                        <Icon name="espera" /> Sem acesso
                      </span>
                    )}
                    {!person.is_you && person.role !== 'owner' && (
                      <button
                        type="button"
                        className="button button-secondary"
                        aria-label={`Gerenciar ${person.name}`}
                        onClick={() => {
                          setDone(null)
                          setManaging(person)
                        }}
                      >
                        Gerenciar
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            {members.data.total === 1 && (
              <p className="hint">Só você por aqui. Convide a equipe para dividir o trabalho.</p>
            )}
            {members.data.total > PAGE_SIZE && (
              <nav className="pager" aria-label="Páginas">
                <span className="hint">
                  {(page - 1) * PAGE_SIZE + 1} a {Math.min(page * PAGE_SIZE, members.data.total)} de{' '}
                  {members.data.total}
                </span>
                <span className="row">
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={page === 1}
                    onClick={() => setPage(page - 1)}
                  >
                    Anterior
                  </button>
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={page * PAGE_SIZE >= members.data.total}
                    onClick={() => setPage(page + 1)}
                  >
                    Próxima
                  </button>
                </span>
              </nav>
            )}
          </>
        )}
      </section>
      <Invitations verified={me.user.email_verified} />
      {managing && (
        <ManageMember
          person={managing}
          owner={me.organization?.role === 'owner'}
          onClose={() => setManaging(null)}
          onDone={changed}
        />
      )}
    </Page>
  )
}

function ManageMember({
  person,
  owner,
  onClose,
  onDone,
}: {
  person: Member
  owner: boolean
  onClose: () => void
  onDone: (message: string) => Promise<void>
}) {
  const [role, setRole] = useState<AssignableRole>(person.role as AssignableRole)
  const [asking, setAsking] = useState<'remove' | 'transfer' | null>(null)
  const [sending, setSending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const path = { membership_id: person.id }

  async function run(action: () => Promise<unknown>, message: string) {
    setSending(true)
    setFailure(null)
    try {
      await action()
      await onDone(message)
    } catch (error) {
      setFailure(messageFor(error))
      setSending(false)
    }
  }

  const change = (body: components['schemas']['MemberIn']) =>
    call(api.PATCH('/api/v1/members/{membership_id}', { params: { path }, body }))

  const title =
    asking === 'remove'
      ? `Remover ${person.name}?`
      : asking === 'transfer'
        ? `Passar a propriedade para ${person.name}?`
        : `Gerenciar ${person.name}`

  return (
    <Dialog title={title} onClose={onClose}>
      {(leave) => (
        <>
          {failure && <Notice tone="danger">{failure}</Notice>}
          {asking === 'remove' && (
            <>
              <p>
                {person.name} perde o acesso na próxima ação que fizer. O que registrou continua no
                histórico.
              </p>
              <div className="form-actions">
                <button
                  type="button"
                  className="button button-danger"
                  disabled={sending}
                  onClick={() =>
                    void run(
                      () => change({ disabled: true }),
                      `${person.name} não tem mais acesso.`,
                    )
                  }
                >
                  Remover pessoa
                </button>
                <button type="button" className="button button-secondary" onClick={leave}>
                  Manter pessoa
                </button>
              </div>
            </>
          )}
          {asking === 'transfer' && (
            <>
              <p>{person.name} passa a ser o proprietário e você vira administrador.</p>
              <div className="form-actions">
                <button
                  type="button"
                  className="button button-danger"
                  disabled={sending}
                  onClick={() =>
                    void run(
                      () =>
                        call(
                          api.POST('/api/v1/organization/transfer-ownership', {
                            body: { membership_id: person.id },
                          }),
                        ),
                      `${person.name} agora é o proprietário.`,
                    )
                  }
                >
                  Passar propriedade
                </button>
                <button type="button" className="button button-secondary" onClick={leave}>
                  Voltar
                </button>
              </div>
            </>
          )}
          {!asking && (
            <>
              <Select
                label="Papel"
                value={role}
                onChange={(event) => setRole(event.target.value as AssignableRole)}
              >
                {ASSIGNABLE.map((value) => (
                  <option key={value} value={value}>
                    {ROLE_NAMES[value]}
                  </option>
                ))}
              </Select>
              <div className="form-actions">
                <button
                  type="button"
                  className="button"
                  disabled={sending || role === person.role}
                  onClick={() => void run(() => change({ role }), 'Papel salvo.')}
                >
                  Salvar papel
                </button>
                {person.disabled ? (
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={sending}
                    onClick={() =>
                      void run(
                        () => change({ disabled: false }),
                        `${person.name} voltou a ter acesso.`,
                      )
                    }
                  >
                    Devolver acesso
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="button button-secondary"
                      onClick={() => setAsking('remove')}
                    >
                      Remover pessoa
                    </button>
                    {owner && (
                      <button
                        type="button"
                        className="button button-quiet"
                        onClick={() => setAsking('transfer')}
                      >
                        Passar propriedade
                      </button>
                    )}
                  </>
                )}
                <button type="button" className="button button-quiet" onClick={leave}>
                  Fechar
                </button>
              </div>
            </>
          )}
        </>
      )}
    </Dialog>
  )
}

function Invitations({ verified }: { verified: boolean }) {
  const client = useQueryClient()
  const list = useQuery({
    queryKey: ['invitations'],
    queryFn: ({ signal }) => call(api.GET('/api/v1/invitations', { signal })),
  })
  const form = useForm<{ email: string; role: AssignableRole }>({
    defaultValues: { email: '', role: 'manager' },
  })
  // o mesmo id para repetir o mesmo convite, que assim não duplica (RNF-12)
  const attempt = useRef<{ id: string; content: string }>(null)
  const [done, setDone] = useState<string | null>(null)
  const [canceling, setCanceling] = useState<Invitation | null>(null)

  const refresh = () => client.invalidateQueries({ queryKey: ['invitations'] })

  const { submit, failure, sending } = useSubmit(form, async (values) => {
    setDone(null)
    const content = JSON.stringify(values)
    if (attempt.current?.content !== content) attempt.current = { id: crypto.randomUUID(), content }
    try {
      await call(api.POST('/api/v1/invitations', { body: { id: attempt.current.id, ...values } }))
    } catch (error) {
      // a resposta de antes se perdeu, mas o convite foi gravado
      if (!(error instanceof ApiError && error.code === 'already_exists')) throw error
    }
    attempt.current = null
    setDone(`Convite enviado para ${values.email}.`)
    form.reset({ email: '', role: values.role })
    await refresh()
  })

  return (
    <>
      <section className="section stack" aria-labelledby="convidar">
        <h2 className="text-title-2" id="convidar">
          Convidar pessoa
        </h2>
        {!verified && <p>Confirme seu e-mail antes de convidar pessoas.</p>}
        <form className="form" onSubmit={submit} noValidate>
          {done && <Notice tone="success">{done}</Notice>}
          {failure && <Notice tone="danger">{failure}</Notice>}
          <Field
            label="E-mail de quem vai entrar"
            type="email"
            autoComplete="off"
            disabled={!verified}
            error={form.formState.errors.email?.message}
            {...form.register('email')}
          />
          <Select
            label="Papel"
            hint="O papel de campo nunca vê valores em dinheiro."
            disabled={!verified}
            {...form.register('role')}
          >
            {ASSIGNABLE.map((value) => (
              <option key={value} value={value}>
                {ROLE_NAMES[value]}
              </option>
            ))}
          </Select>
          <div className="form-actions">
            <button className="button" disabled={sending || !verified}>
              {sending ? 'Enviando…' : 'Enviar convite'}
            </button>
          </div>
        </form>
      </section>
      <section className="section stack" aria-labelledby="esperando">
        <h2 className="text-title-2" id="esperando">
          Convites esperando
        </h2>
        {list.isPending && <Loading />}
        {list.isError && <Failure error={list.error} retry={() => void list.refetch()} />}
        {list.data?.items.length === 0 && <p>Nenhum convite esperando.</p>}
        {list.data && list.data.items.length > 0 && (
          <ul className="list">
            {list.data.items.map((item) => (
              <li key={item.id}>
                <span className="list-main">
                  <span>{item.email}</span>
                  <span className="hint">
                    {ROLE_NAMES[item.role]}, vale até {day.format(new Date(item.expires_at))}
                  </span>
                </span>
                <span className="row">
                  {item.expired && (
                    <span className="status status-danger">
                      <Icon name="atencao" /> Vencido
                    </span>
                  )}
                  <button
                    type="button"
                    className="button button-secondary"
                    aria-label={`Cancelar convite de ${item.email}`}
                    onClick={() => setCanceling(item)}
                  >
                    Cancelar convite
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {canceling && (
        <CancelInvitation
          invitation={canceling}
          onClose={() => setCanceling(null)}
          onDone={async () => {
            setCanceling(null)
            setDone('Convite cancelado.')
            await refresh()
          }}
        />
      )}
    </>
  )
}

function CancelInvitation({
  invitation,
  onClose,
  onDone,
}: {
  invitation: Invitation
  onClose: () => void
  onDone: () => Promise<void>
}) {
  const [sending, setSending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  async function cancel() {
    setSending(true)
    setFailure(null)
    try {
      await call(
        api.POST('/api/v1/invitations/{invitation_id}/revoke', {
          params: { path: { invitation_id: invitation.id } },
        }),
      )
      await onDone()
    } catch (error) {
      setFailure(messageFor(error))
      setSending(false)
    }
  }

  return (
    <Dialog title={`Cancelar o convite de ${invitation.email}?`} onClose={onClose}>
      {(leave) => (
        <>
          {failure && <Notice tone="danger">{failure}</Notice>}
          <p>O link enviado para de funcionar.</p>
          <div className="form-actions">
            <button
              type="button"
              className="button button-danger"
              disabled={sending}
              onClick={() => void cancel()}
            >
              Cancelar convite
            </button>
            <button type="button" className="button button-secondary" onClick={leave}>
              Manter convite
            </button>
          </div>
        </>
      )}
    </Dialog>
  )
}

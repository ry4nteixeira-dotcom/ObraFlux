/** Lançar uma conta, ou várias iguais mês a mês, e corrigir uma que já existe (RF-15). */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm, type UseFormReturn } from 'react-hook-form'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import { created, useAttemptId } from '../../lib/attempt'
import { todayHere } from '../../lib/dates'
import { useSubmit } from '../../lib/forms'
import { fromText, LIMIT, parseTyped, show, toText } from '../../lib/money'
import { useAdmin } from '../../lib/session'
import { useFresh } from '../../lib/fresh'
import { Failure, Loading, Notice } from '../../ui/feedback'
import { Field, NumberField, Select } from '../../ui/Field'
import { Page } from '../../ui/Page'
import type { Picked } from '../../ui/Picker'
import { projectQuery } from '../projects/api'
import {
  CATEGORIES,
  entriesChanged,
  entryQuery,
  listOfDirection,
  type Direction,
  type Entry,
} from './api'
import { InstallmentsPreview, readCount } from './Installments'
import { ProjectPicker } from './ProjectPicker'

type Values = {
  description: string
  amount: string
  due_on: string
  installments: string
  stage_id: string
  category: Entry['category']
  counterparty: string
}

const AMOUNT = 'Escreva um valor como 1.250,90.'

function readAmount(typed: string): bigint | null {
  const value = parseTyped(typed, 2)
  return value === null || value > LIMIT ? null : value
}

export function NewEntryPage() {
  const admin = useAdmin()
  const queries = useQueryClient()
  const navigate = useNavigate()
  const attemptId = useAttemptId()
  const [params] = useSearchParams()
  const from = params.get('obra')
  const origin = useQuery({ ...projectQuery(from ?? ''), enabled: Boolean(from) })
  const [direction, setDirection] = useState<Direction>(
    params.get('tipo') === 'receber' ? 'receivable' : 'payable',
  )
  // nulo: a pessoa tirou; indefinido: ainda vale a obra do endereço
  const [picked, setPicked] = useState<Picked | null>()
  const project = picked === undefined ? (origin.data ?? null) : picked
  const [projectError, setProjectError] = useState<string>()
  const form = useForm<Values>({
    defaultValues: {
      description: '',
      amount: '',
      due_on: todayHere(),
      installments: '1',
      stage_id: params.get('etapa') ?? '',
      // o link de "A receber" já abre como recebimento: sem isto ele sairia como material
      category: params.get('tipo') === 'receber' ? 'contract' : 'material',
      counterparty: '',
    },
  })
  const [amount, installments, due_on] = form.watch(['amount', 'installments', 'due_on'])
  const count = readCount(installments)
  const back = from ? `/obras/${from}/lancamentos` : listOfDirection(direction)

  const { submit, failure, sending } = useSubmit(form, async (values) => {
    const cents = readAmount(values.amount)
    if (cents === null) form.setError('amount', { message: AMOUNT })
    if (count === null) form.setError('installments', { message: 'De 1 a 60.' })
    const lost = !admin && !project
    if (lost) setProjectError('Escolha a obra.')
    if (cents === null || count === null || lost) return
    const body = {
      direction,
      project_id: project?.id ?? null,
      stage_id: (project && values.stage_id) || null,
      category: values.category,
      description: values.description,
      counterparty: values.counterparty.trim() || null,
      amount: toText(cents, 2),
      due_on: values.due_on,
      installments: count,
    }
    const id = attemptId(body)
    await created(call(api.POST('/api/v1/finance/entries', { body: { id, ...body } })))
    await entriesChanged(queries)
    await navigate(back, { replace: true, viewTransition: true })
  })

  const payable = direction === 'payable'
  return (
    <Page
      title={payable ? 'Lançar conta a pagar' : 'Lançar conta a receber'}
      back={{ to: back, label: from ? 'Lançamentos da obra' : payable ? 'A pagar' : 'A receber' }}
    >
      <form className="form" onSubmit={submit} noValidate>
        {failure && <Notice tone="danger">{failure}</Notice>}
        {admin && (
          <fieldset className="choice">
            <legend className="sr-only">Tipo</legend>
            {(
              [
                ['payable', 'A pagar'],
                ['receivable', 'A receber'],
              ] as const
            ).map(([value, label]) => (
              <label key={value}>
                <input
                  type="radio"
                  name="direction"
                  checked={direction === value}
                  onChange={() => {
                    setDirection(value)
                    form.setValue('category', value === 'payable' ? 'material' : 'contract')
                  }}
                />
                {label}
              </label>
            ))}
          </fieldset>
        )}
        <EntryFields
          form={form}
          direction={direction}
          project={project}
          projectError={project ? undefined : projectError}
          needsProject={!admin}
          onProject={(next) => {
            setPicked(next)
            setProjectError(undefined)
            form.setValue('stage_id', '')
          }}
          amountLabel="Valor total"
        >
          <Field
            label="Parcelas"
            inputMode="numeric"
            hint="Uma conta só: deixe 1."
            error={form.formState.errors.installments?.message}
            {...form.register('installments')}
          />
          <InstallmentsPreview total={readAmount(amount)} count={count} first={due_on} />
        </EntryFields>
        <div className="form-actions">
          <button className="button" disabled={sending}>
            {sending ? 'Lançando…' : payable ? 'Lançar conta a pagar' : 'Lançar conta a receber'}
          </button>
        </div>
      </form>
    </Page>
  )
}

export function EditEntryPage() {
  const id = useParams().id!
  const entry = useFresh(entryQuery(id))
  return (
    <Page title="Editar conta" back={{ to: `/financeiro/${id}`, label: 'Voltar à conta' }}>
      {entry.isPending && <Loading />}
      {entry.isError && <Failure error={entry.error} retry={() => void entry.refetch()} />}
      {entry.data && <EditForm key={id} entry={entry.data} />}
    </Page>
  )
}

function EditForm({ entry }: { entry: Entry }) {
  const admin = useAdmin()
  const queries = useQueryClient()
  const navigate = useNavigate()
  const [project, setProject] = useState<Picked | null>(entry.project)
  const [projectError, setProjectError] = useState<string>()
  // paga (RN-18) ou nascida das diárias (RN-15): valor, obra, etapa e categoria ficam como estão
  const fixed = entry.status === 'paid' || entry.origin === 'closing'
  const form = useForm<Values>({
    defaultValues: {
      description: entry.description,
      amount: show(fromText(entry.amount, 2)),
      due_on: entry.due_on,
      installments: '1',
      stage_id: entry.stage?.id ?? '',
      category: entry.category,
      counterparty: entry.counterparty ?? '',
    },
  })
  const { submit, failure, sending } = useSubmit(form, async (values) => {
    const cents = readAmount(values.amount)
    if (cents === null) return form.setError('amount', { message: AMOUNT })
    if (!admin && !project) return setProjectError('Escolha a obra.')
    const next = await call(
      api.PATCH('/api/v1/finance/entries/{entry_id}', {
        params: { path: { entry_id: entry.id } },
        body: {
          description: values.description,
          counterparty: values.counterparty.trim() || null,
          due_on: values.due_on,
          ...(fixed
            ? {}
            : {
                amount: toText(cents, 2),
                category: values.category,
                project_id: project?.id ?? null,
                stage_id: (project && values.stage_id) || null,
              }),
        },
      }),
    )
    await entriesChanged(queries, next)
    await navigate(`/financeiro/${entry.id}`, { replace: true, viewTransition: true })
  })
  return (
    <form className="form" onSubmit={submit} noValidate>
      {failure && <Notice tone="danger">{failure}</Notice>}
      {fixed && (
        <Notice>
          {entry.status === 'paid'
            ? 'Conta paga não muda de valor, obra ou categoria. Para mudar, estorne a baixa antes.'
            : 'Esta conta representa diárias fechadas: valor, obra e categoria não mudam.'}
        </Notice>
      )}
      <EntryFields
        form={form}
        direction={entry.direction}
        project={project}
        projectError={project ? undefined : projectError}
        needsProject={!admin}
        onProject={(next) => {
          setProject(next)
          form.setValue('stage_id', '')
        }}
        amountLabel="Valor"
        fixed={fixed}
      />
      <div className="form-actions">
        <button className="button" disabled={sending}>
          {sending ? 'Salvando…' : 'Salvar conta'}
        </button>
      </div>
    </form>
  )
}

function EntryFields({
  form,
  direction,
  project,
  projectError,
  needsProject,
  onProject,
  amountLabel,
  fixed = false,
  children,
}: {
  form: UseFormReturn<Values>
  direction: Direction
  project: Picked | null
  projectError: string | undefined
  needsProject: boolean
  onProject: (project: Picked | null) => void
  amountLabel: string
  fixed?: boolean
  children?: React.ReactNode
}) {
  const errors = form.formState.errors
  const payable = direction === 'payable'
  const details = useQuery({ ...projectQuery(project?.id ?? ''), enabled: Boolean(project) })
  const stages = project ? (details.data?.stages ?? []) : []
  const categories = Object.entries(CATEGORIES).filter(
    ([value]) => !payable || value !== 'contract',
  )
  return (
    <>
      <Field
        label="Descrição"
        maxLength={200}
        error={errors.description?.message}
        {...form.register('description')}
      />
      <NumberField
        label={amountLabel}
        disabled={fixed}
        error={errors.amount?.message}
        {...form.register('amount')}
      />
      <Field
        label="Vencimento"
        type="date"
        error={errors.due_on?.message}
        {...form.register('due_on')}
      />
      {children}
      {fixed ? (
        project && <Field label="Obra" value={project.name} disabled readOnly />
      ) : (
        <ProjectPicker
          value={project}
          optional={!needsProject}
          error={projectError}
          onPick={onProject}
        />
      )}
      {stages.length > 0 && (
        <Select
          label="Etapa"
          disabled={fixed}
          hint={payable && !fixed ? 'É ela que diz onde o custo aperta.' : undefined}
          error={errors.stage_id?.message}
          {...form.register('stage_id')}
        >
          <option value="">Sem etapa</option>
          {stages.map((stage) => (
            <option key={stage.id} value={stage.id}>
              {stage.name}
            </option>
          ))}
        </Select>
      )}
      <Select
        label="Categoria"
        disabled={fixed}
        error={errors.category?.message}
        {...form.register('category')}
      >
        {categories.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </Select>
      <Field
        label={payable ? 'Fornecedor ou favorecido' : 'Quem paga'}
        optional
        maxLength={160}
        error={errors.counterparty?.message}
        {...form.register('counterparty')}
      />
    </>
  )
}

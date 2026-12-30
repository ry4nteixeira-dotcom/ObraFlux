// A equipe do cenário de referência, como a API a devolve. A folha do dia não tem valor nenhum.
import type { components } from '../lib/api/schema'

type DaySheet = components['schemas']['DaySheetOut']
type DayWorker = DaySheet['workers'][number]
type Worker = components['schemas']['WorkerOut']
type Log = components['schemas']['LogOut']

export const dayWorker = (changes: Partial<DayWorker> = {}): DayWorker => ({
  id: 'w1',
  name: 'João Pereira',
  trade: 'Pedreiro',
  role_note: null,
  assigned: true,
  elsewhere: '0',
  ...changes,
})

export const daySheet = (changes: Partial<DaySheet> = {}): DaySheet => ({
  project_id: 'o1',
  date: '2026-12-30',
  workers: [
    dayWorker(),
    dayWorker({ id: 'w2', name: 'Carlos Souza', trade: 'Servente' }),
    dayWorker({ id: 'w3', name: 'Marcos Lima', trade: 'Pintor', assigned: false }),
  ],
  logs: [],
  ...changes,
})

export const dayLog = (
  worker_id: string,
  stage_id: string | null,
  day_fraction: string,
  changes: object = {},
) => ({ worker_id, stage_id, day_fraction, closed: false, editable: true, ...changes })

export const worker = (changes: Partial<Worker> = {}): Worker => ({
  id: 'w1',
  name: 'João Pereira',
  trade: 'Pedreiro',
  phone: null,
  daily_rate: '200.00',
  archived: false,
  ...changes,
})

export const workLog = (changes: Partial<Log> = {}): Log => ({
  id: 'd1',
  worker: { id: 'w1', name: 'João Pereira' },
  project: { id: 'o1', name: 'Reforma do apartamento 302', status: 'active' },
  stage: { id: 'e1', name: 'Alvenaria' },
  work_date: '2026-12-29',
  day_fraction: '1',
  rate: '200.00',
  amount: '200.00',
  closed: false,
  entry_id: null,
  ...changes,
})

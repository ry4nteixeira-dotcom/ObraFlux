/** Transforma a resposta da API em dado ou em um erro com `code` (docs/API.md). */
export type FieldProblem = { field: string; code: string }

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly requestId: string | null,
    readonly errors: FieldProblem[] = [],
  ) {
    super(code)
  }
}

/** Avisa quando o servidor diz que a sessão acabou, em qualquer pedido. */
export const sessionEvents = new EventTarget()
export const SESSION_ENDED = 'session-ended'

type Answer<T> = { data?: T; error?: unknown; response: Response }
type Problem = { code?: string; request_id?: string; errors?: FieldProblem[] }

export async function call<T>(pending: Promise<Answer<T>>): Promise<T> {
  let answer: Answer<T>
  try {
    answer = await pending
  } catch {
    throw new ApiError(0, 'network', null) // sem rede, ou sem resposta a tempo
  }
  const { data, error, response } = answer
  if (response.ok) return data as T
  const problem = (typeof error === 'object' && error !== null ? error : {}) as Problem
  if (problem.code === 'unauthenticated') sessionEvents.dispatchEvent(new Event(SESSION_ENDED))
  throw new ApiError(
    response.status,
    problem.code ?? 'internal_error',
    problem.request_id ?? `HTTP ${response.status}`,
    problem.errors ?? [],
  )
}

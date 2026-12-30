import createClient from 'openapi-fetch'
import type { paths } from './schema'

/** RNF-12: a tela desiste depois disto, acima do tempo para o servidor acordar. */
export const TIMEOUT_MS = 90_000

function fetchWithDeadline(request: Request): Promise<Response> {
  const deadline = new AbortController()
  // o prazo cobre também o corpo da resposta; abortar depois de tudo lido não faz nada
  setTimeout(
    () => deadline.abort(new DOMException('sem resposta a tempo', 'TimeoutError')),
    TIMEOUT_MS,
  )
  return fetch(request, { signal: AbortSignal.any([request.signal, deadline.signal]) })
}

export const api = createClient<paths>({
  baseUrl: globalThis.location.origin, // mesma origem, sem CORS (D-02)
  fetch: fetchWithDeadline,
})

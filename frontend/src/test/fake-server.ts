// Um servidor de mentira para os testes das telas: responde por "MÉTODO /caminho".
import { vi } from 'vitest'
import type { components } from '../lib/api/schema'

type Me = components['schemas']['MeOut']
type Role = components['schemas']['OrganizationRef']['role']
type Member = components['schemas']['MemberOut']
type Reply = (() => Response | Promise<Response>) | typeof fetch

export const server = vi.fn<typeof fetch>()

export function answer(status: number, body?: object): () => Response {
  return () =>
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { 'content-type': status < 400 ? 'application/json' : 'application/problem+json' },
    })
}

export function problem(
  status: number,
  code: string,
  requestId = 'req-1',
  errors?: { field: string; code: string }[],
): () => Response {
  return answer(status, { status, code, request_id: requestId, errors })
}

/** Só responde quando o teste mandar, para ver o que acontece enquanto o servidor pensa. */
export function held() {
  let give: (response: Response) => void = () => {}
  return {
    reply: () => new Promise<Response>((resolve) => (give = resolve)),
    respond: (reply: () => Response) => give(reply()),
  }
}

/** Não responde; como o fetch real, desiste quando o sinal é abortado. */
export const silent: typeof fetch = (input, init) =>
  new Promise((_, reject) => {
    const signal = init?.signal ?? (input as Request).signal
    signal.addEventListener('abort', () => reject(signal.reason))
  })

const bodies = new Map<string, Promise<unknown>[]>()

export function serve(routes: Record<string, Reply>): void {
  bodies.clear()
  server.mockImplementation((input, init) => {
    const request = input as Request
    const key = `${request.method} ${new URL(request.url).pathname}`
    const reply = routes[key]
    if (!reply) return Promise.resolve(problem(404, 'not_found')())
    const list = bodies.get(key) ?? []
    list.push(request.method === 'GET' ? Promise.resolve(null) : request.clone().text())
    bodies.set(key, list)
    return reply.length === 0
      ? Promise.resolve((reply as () => Response | Promise<Response>)())
      : (reply as typeof fetch)(input, init)
  })
}

/** O que foi enviado em cada chamada a esta rota, já lido como JSON. */
export async function requests(key: string): Promise<unknown[]> {
  const sent = await Promise.all(bodies.get(key) ?? [])
  return sent.map((body) => (typeof body === 'string' && body ? JSON.parse(body) : body))
}

export function company(role: Role, name = 'Reformas Souza', id = 'org-id') {
  return { id, name, role }
}

export function me(role: Role, user: Partial<Me['user']> = {}): Me {
  const active = company(role)
  return {
    user: {
      id: 'u1',
      name: 'Ana Souza',
      email: 'ana@exemplo.com',
      email_verified: true,
      ...user,
    },
    organization: active,
    organizations: [active],
  }
}

/** Uma página de lista, como a API a devolve. */
export const listOf = (items: object[], total = items.length, page = 1) =>
  answer(200, { items, total, page, page_size: 50 })

export function member(changes: Partial<Member> = {}): Member {
  return {
    id: 'm1',
    name: 'Ana Souza',
    email: 'ana@exemplo.com',
    role: 'owner',
    disabled: false,
    is_you: true,
    ...changes,
  }
}

/** Escolher um cliente pelo nome, ou cadastrar um novo sem sair da tela. */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { call } from '../../lib/api/call'
import { api } from '../../lib/api/client'
import { created, useAttemptId } from '../../lib/attempt'
import { messageFor } from '../../lib/messages'
import { Picker, type Picked } from '../../ui/Picker'
import { clientsQuery } from './api'

export type { Picked }

const useFound = (search: string, enabled: boolean) =>
  useQuery({ ...clientsQuery(search, { page_size: 6 }), enabled })

export function ClientPicker({
  value,
  onPick,
  error,
}: {
  value: Picked | null
  onPick: (client: Picked | null) => void
  error?: string
}) {
  const queries = useQueryClient()
  const attemptId = useAttemptId()
  const [failure, setFailure] = useState<string | null>(null)
  const [sending, setSending] = useState(false)

  async function create(name: string, picked: () => void) {
    setSending(true)
    setFailure(null)
    const client = { id: attemptId(name), name }
    try {
      await created(call(api.POST('/api/v1/clients', { body: client })))
      await queries.invalidateQueries({ queryKey: ['clients'] })
      onPick(client)
      picked()
    } catch (reason) {
      setFailure(messageFor(reason))
    }
    setSending(false)
  }

  return (
    <Picker
      label="Cliente"
      plural="Clientes"
      value={value}
      onPick={onPick}
      error={failure ?? error}
      useFound={useFound}
      create={(search, picked) => (
        <button type="button" disabled={sending} onClick={() => void create(search, picked)}>
          <b>Cadastrar “{search}”</b>
        </button>
      )}
    />
  )
}

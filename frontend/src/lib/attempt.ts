/** Repetir um envio que se perdeu não pode duplicar (RNF-12). */
import { useCallback, useRef } from 'react'
import { ApiError } from './api/call'

/** O mesmo `id` enquanto o conteúdo for o mesmo; conteúdo novo é outro registro. */
export function useAttemptId(): (content: unknown) => string {
  const attempt = useRef<{ id: string; content: string }>(null)
  return useCallback((content) => {
    const text = JSON.stringify(content)
    if (attempt.current?.content !== text) {
      attempt.current = { id: crypto.randomUUID(), content: text }
    }
    return attempt.current!.id
  }, [])
}

/** A resposta de antes se perdeu, mas o registro foi gravado: já existir é sucesso. */
export async function created(pending: Promise<unknown>): Promise<void> {
  try {
    await pending
  } catch (error) {
    if (!(error instanceof ApiError && error.code === 'already_exists')) throw error
  }
}

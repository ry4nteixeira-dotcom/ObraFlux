/** Baixar uma planilha (RF-22): espera à vista e recusa explicada, como em qualquer envio. */
import { useState } from 'react'
import { download } from '../lib/download'
import { messageFor } from '../lib/messages'
import { Notice } from './feedback'

export function ExportButton({
  name,
  file,
  children = 'Baixar planilha',
}: {
  name: string
  file: () => Parameters<typeof download>[0]
  children?: string
}) {
  const [sending, setSending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  async function save() {
    setSending(true)
    setFailure(null)
    try {
      await download(file(), name)
    } catch (error) {
      setFailure(messageFor(error))
    }
    setSending(false)
  }
  return (
    <div className="stack list-foot">
      {failure && <Notice tone="danger">{failure}</Notice>}
      <button
        type="button"
        className="button button-quiet"
        disabled={sending}
        onClick={() => void save()}
      >
        {sending ? 'Preparando…' : children}
      </button>
    </div>
  )
}

/** Baixa um arquivo da API com a sessão, e trata a recusa como em qualquer outro pedido. */
import { call } from './api/call'

export async function download(
  pending: Promise<{ data?: unknown; error?: unknown; response: Response }>,
  name: string,
): Promise<void> {
  const file = (await call(pending)) as Blob
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = name
  link.click()
  URL.revokeObjectURL(link.href)
}

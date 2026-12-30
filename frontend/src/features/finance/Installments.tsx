/** Como o total se divide, antes de gravar. Quem divide de verdade é o servidor (RN-16). */
import { addMonths, showDay } from '../../lib/dates'
import { installments, reais } from '../../lib/money'

export const MAX_INSTALLMENTS = 60

/** O número de parcelas digitado, ou nulo quando não serve. */
export function readCount(typed: string): number | null {
  const count = /^\d{1,2}$/.test(typed.trim()) ? Number(typed) : 0
  return count >= 1 && count <= MAX_INSTALLMENTS ? count : null
}

export function InstallmentsPreview({
  total,
  count,
  first,
}: {
  total: bigint | null
  count: number | null
  first: string
}) {
  if (!total || !count || count === 1 || total < BigInt(count)) return null
  const parts = installments(total, count)
  const larger = parts.filter((part) => part === parts[0]).length
  const same = larger === count
  const last = first && showDay(addMonths(first, count - 1))
  return (
    <p className="hint num" role="status">
      {same
        ? `${count} parcelas de ${reais(parts[0]!)}`
        : `${larger} de ${reais(parts[0]!)} e ${count - larger} de ${reais(parts.at(-1)!)}`}
      {', uma por mês'}
      {last && `, a última em ${last}`}.
    </p>
  )
}

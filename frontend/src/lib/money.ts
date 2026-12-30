/**
 * Dinheiro na tela: inteiros de centavos (BigInt), com metade para longe do zero, como o servidor
 * (RN-01 a RN-03, RN-28). O que aparece aqui é a prévia; quem decide é ele.
 */

/** R$ 999.999.999,99: o máximo de qualquer valor, digitado ou calculado. */
export const LIMIT = 99_999_999_999n
export const MAX_MARGIN = 9_090n // 90,90%
export const MAX_MARKUP = 99_999n // 999,99%

const MINUS = '−'
const grouped = new Intl.NumberFormat('pt-BR')

const size = (value: bigint) => (value < 0n ? -value : value)

/** Divisão com metade para longe do zero (RN-01). */
export function divide(value: bigint, by: bigint): bigint {
  const sign = value < 0n !== by < 0n ? -1n : 1n
  return sign * ((size(value) * 2n + size(by)) / (size(by) * 2n))
}

/** "1250.90", como a API manda, em inteiro com `places` casas. */
export function fromText(text: string, places: number): bigint {
  const [whole = '0', fraction = ''] = text.replace('-', '').split('.')
  const value = BigInt(whole + fraction.padEnd(places, '0').slice(0, places))
  return text.startsWith('-') ? -value : value
}

export function toText(value: bigint, places: number): string {
  const digits = String(size(value)).padStart(places + 1, '0')
  return `${value < 0n ? '-' : ''}${digits.slice(0, -places)}.${digits.slice(-places)}`
}

/** O que a pessoa digitou, "1.250,90", em inteiro; nulo quando não é um número que se aceite. */
export function parseTyped(typed: string, places: number): bigint | null {
  let text = typed.trim()
  // "12.50": ponto usado como vírgula. Já "1.250" é mil duzentos e cinquenta
  if (/^[0-9]+\.([0-9]{1,2}|[0-9]{4})$/.test(text)) text = text.replace('.', ',')
  const match = /^([0-9]{1,12}|[0-9]{1,3}(?:\.[0-9]{3})+)(?:,([0-9]*))?$/.exec(text)
  const fraction = match?.[2] ?? ''
  if (!match || fraction.length > places) return null
  return BigInt(match[1]!.replaceAll('.', '') + fraction.padEnd(places, '0'))
}

/** Centavos, ou centésimos, para "1.250,90". */
export function show(value: bigint): string {
  const [whole, cents] = [size(value) / 100n, size(value) % 100n]
  return `${value < 0n ? MINUS : ''}${grouped.format(whole)},${String(cents).padStart(2, '0')}`
}

export function reais(amount: string | bigint): string {
  const value = typeof amount === 'string' ? fromText(amount, 2) : amount
  return `${value < 0n ? `${MINUS}\u00a0` : ''}R$\u00a0${show(size(value))}`
}

export function percent(amount: string | bigint): string {
  return `${show(typeof amount === 'string' ? fromText(amount, 2) : amount)}%`
}

/** "125000.5" para "125.000,5". */
export function quantity(text: string): string {
  const [whole = '0', fraction] = text.split('.')
  return grouped.format(BigInt(whole)) + (fraction ? `,${fraction}` : '')
}

/** Partes que somam o total exato: o centavo restante vai para as primeiras (RN-16). */
export function installments(total: bigint, count: number): bigint[] {
  const base = total / BigInt(count)
  const extra = Number(total % BigInt(count))
  return Array.from({ length: count }, (_, index) => base + (index < extra ? 1n : 0n))
}

/** Quantidade em décimos de milésimo × custo unitário em centavos. */
export const lineCost = (amount: bigint, unitCost: bigint) => divide(amount * unitCost, 10_000n)

export const linePrice = (cost: bigint, markup: bigint) =>
  divide(cost * (10_000n + markup), 10_000n)

export const markupFromMargin = (margin: bigint) => divide(margin * 10_000n, 10_000n - margin)

export const marginFromMarkup = (markup: bigint) => divide(markup * 10_000n, 10_000n + markup)

/** Quanto do preço sobra, em centésimos de %. Sem preço, não há margem. */
export function marginOf(price: bigint, cost: bigint): bigint | null {
  return price === 0n ? null : divide((price - cost) * 10_000n, price)
}

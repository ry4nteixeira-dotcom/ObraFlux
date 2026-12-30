/** Datas em português. Dia ("2026-12-08") nunca passa por fuso; instante usa o relógio daqui. */
import { useEffect, useState } from 'react'

const DAY_MS = 86_400_000
const time = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' })
const long = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

const pad = (value: number) => String(value).padStart(2, '0')
const isoOf = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

export const showDay = (day: string) => day.split('-').reverse().join('/')

/** "terça-feira, 29 de dezembro de 2026" */
export const showLongDay = (day: string) => long.format(Date.parse(day))

export const showTime = (instant: string) => time.format(new Date(instant))

/** O dia de um instante, no relógio daqui. */
export const showDate = (instant: string) => showDay(isoOf(new Date(instant)))

export const showInstant = (instant: string) => `${showDate(instant)}, às ${showTime(instant)}`

export const todayHere = () => isoOf(new Date())

/** O dia de hoje, conferido de novo quando a pessoa volta à tela: o celular passa a noite aberto. */
export function useToday(): string {
  const [today, setToday] = useState(todayHere)
  useEffect(() => {
    const check = () => setToday(todayHere())
    window.addEventListener('visibilitychange', check)
    return () => window.removeEventListener('visibilitychange', check)
  }, [])
  return today
}

export const addDays = (day: string, count: number) =>
  new Date(Date.parse(day) + count * DAY_MS).toISOString().slice(0, 10)

/** O mesmo dia do mês, tantos meses depois; se não existir, o último do mês (RN-40). */
export function addMonths(day: string, count: number): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number]
  const index = year * 12 + month - 1 + count
  const [nextYear, nextMonth] = [Math.floor(index / 12), (index % 12) + 1]
  const last = new Date(Date.UTC(nextYear, nextMonth, 0)).getUTCDate()
  return `${nextYear}-${pad(nextMonth)}-${pad(Math.min(date, last))}`
}

const monthName = new Intl.DateTimeFormat('pt-BR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

/** Para começar uma linha: "Janeiro de 2027". */
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** "janeiro de 2027" */
export const showMonth = (day: string) => monthName.format(Date.parse(day))

/** Dias de `from` até `day`; negativo quando já passou. */
export const daysUntil = (day: string, from = todayHere()) =>
  Math.round((Date.parse(day) - Date.parse(from)) / DAY_MS)

export const days = (count: number) => `${count} ${count === 1 ? 'dia' : 'dias'}`

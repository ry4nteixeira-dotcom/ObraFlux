import { expect, test, vi } from 'vitest'
import { addMonths, addDays, daysUntil, showDay, showInstant, showTime, todayHere } from './dates'

test('a day is written without passing through a time zone', () => {
  expect(showDay('2026-12-08')).toBe('08/12/2026')
})

test('instants use the clock of who is looking', () => {
  const instant = new Date(2026, 11, 8, 14, 5).toISOString()

  expect(showTime(instant)).toBe('14:05')
  expect(showInstant(instant)).toBe('08/12/2026, às 14:05')
})

test('days are added and counted across months and years', () => {
  expect(addDays('2026-12-25', 15)).toBe('2027-01-09')
  expect(addDays('2027-03-01', -1)).toBe('2027-02-28')
  expect(daysUntil('2027-01-09', '2026-12-25')).toBe(15)
  expect(daysUntil('2026-12-22', '2026-12-29')).toBe(-7)
})

test('today is the local day, even late at night', () => {
  vi.useFakeTimers({ now: new Date(2026, 11, 31, 23, 59) })

  expect(todayHere()).toBe('2026-12-31')

  vi.useRealTimers()
})

test('a month later keeps the day, or stops at the end of the month', () => {
  expect(addMonths('2027-01-31', 1)).toBe('2027-02-28')
  expect(addMonths('2027-11-15', 3)).toBe('2028-02-15')
  expect(addMonths('2027-01-10', -1)).toBe('2026-12-10')
})

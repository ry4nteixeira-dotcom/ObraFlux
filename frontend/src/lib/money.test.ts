// Os mesmos casos que o servidor acerta (specs/001-nucleo/calculos.json): a prévia não pode divergir.
import { expect, test } from 'vitest'
import cases from '../../../specs/001-nucleo/calculos.json'
import {
  fromText,
  installments,
  lineCost,
  linePrice,
  marginOf,
  markupFromMargin,
  parseTyped,
  percent,
  quantity,
  reais,
  toText,
} from './money'

const cents = (text: string) => fromText(text, 2)

test.each(cases.linhas)('$quantity × $unit_cost with $markup% costs $cost', (line) => {
  const cost = lineCost(fromText(line.quantity, 4), cents(line.unit_cost))

  expect(toText(cost, 2)).toBe(line.cost)
  expect(toText(linePrice(cost, cents(line.markup)), 2)).toBe(line.price)
})

test.each(cases.markup_da_margem)('a margin of $margin% needs $markup% of markup', (pair) => {
  expect(toText(markupFromMargin(cents(pair.margin)), 2)).toBe(pair.markup)
})

test.each(cases.margem_efetiva)('$price over $cost leaves $margin%', ({ price, cost, margin }) => {
  const found = marginOf(cents(price), cents(cost))

  expect(found === null ? null : toText(found, 2)).toBe(margin)
})

test.each(cases.parcelas)('$amount in $count parts adds up', ({ amount, count, parts }) => {
  expect(installments(cents(amount), count).map((part) => toText(part, 2))).toEqual(parts)
})

test.each([
  ['1.250,90', 2, '1250.90'],
  ['1250,9', 2, '1250.90'],
  ['1250', 2, '1250.00'],
  ['12.50', 2, '12.50'], // teclado com ponto no lugar da vírgula
  ['12.5', 4, '12.5000'],
  ['1.250', 2, '1250.00'],
  ['125.000,5', 4, '125000.5000'],
  [' 7 ', 2, '7.00'],
  [',5', 2, null],
  ['1,234', 2, null],
  ['1.25.0', 2, null],
  ['12,', 2, '12.00'],
  ['-3', 2, null],
  ['dez', 2, null],
  ['', 2, null],
  ['١٢', 2, null],
])('reads "%s" as typed in Portuguese', (typed, places, expected) => {
  const value = parseTyped(typed, places)

  expect(value === null ? null : toText(value, places)).toBe(expected)
})

test('writes money, percentages and quantities in Portuguese', () => {
  expect(reais('8200.00')).toBe('R$\u00a08.200,00')
  expect(reais('-66.46')).toBe('−\u00a0R$\u00a066,46')
  expect(reais('999999999.99')).toBe('R$\u00a0999.999.999,99')
  expect(percent('24.39')).toBe('24,39%')
  expect(percent('-50.00')).toBe('−50,00%')
  expect(quantity('125000.5')).toBe('125.000,5')
  expect(quantity('100')).toBe('100')
})

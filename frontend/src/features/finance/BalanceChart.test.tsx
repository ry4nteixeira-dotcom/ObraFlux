// @vitest-environment jsdom
// Trocar o período com o ponteiro sobre o gráfico não derruba a tela.
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { cashFlow } from '../../test/finance'
import { BalanceChart } from './BalanceChart'

afterEach(cleanup)

test('a shorter period list arrives while a period is pointed at', () => {
  const flow = cashFlow()
  const { container, rerender } = render(<BalanceChart flow={flow} group="month" />)
  const hits = container.querySelectorAll('.cash-hit')
  fireEvent.pointerDown(hits[hits.length - 1]!)

  const shorter = cashFlow({ periods: flow.periods.slice(0, 1) })
  rerender(<BalanceChart flow={shorter} group="month" />)

  expect(container.querySelector('svg')).toBeTruthy()
})

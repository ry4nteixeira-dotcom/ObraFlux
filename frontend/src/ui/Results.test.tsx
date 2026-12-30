// @vitest-environment jsdom
// A busca não pode apagar o que a pessoa digita enquanto o endereço ainda não mudou.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { SearchBox } from './Results'

afterEach(cleanup)

test('the text stays while the address is still the old one, and follows it after', () => {
  const onSearch = vi.fn()
  const box = (value: string) => <SearchBox label="Buscar" value={value} onSearch={onSearch} />
  const { rerender } = render(box(''))
  const input = () => screen.getByLabelText<HTMLInputElement>('Buscar')

  fireEvent.change(input(), { target: { value: 'mar' } })
  fireEvent.keyDown(input(), { key: 'Enter' })
  expect(onSearch).toHaveBeenCalledWith('mar')
  expect(input().value).toBe('mar')

  fireEvent.change(input(), { target: { value: 'marc' } })
  rerender(box('mar'))
  expect(input().value).toBe('marc')

  rerender(box('')) // "Limpar a busca", por fora
  expect(input().value).toBe('')
})

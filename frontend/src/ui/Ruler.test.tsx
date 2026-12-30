// @vitest-environment jsdom
// A Régua (DESIGN_SYSTEM §1; RN-26): o desenho acompanha os números, e a frase diz o que fazer.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { describeCost, PullRuler, Ruler } from './Ruler'

afterEach(cleanup)

const cents = (reais: number) => BigInt(Math.round(reais * 100))
const text = (node: Element) => node.textContent!.replaceAll('\u00a0', ' ')

test.each([
  // o cenário de referência: 59,38% do previsto contra 40% de progresso
  [40, 3200, 1900, 'Custo 19 pontos à frente do progresso'],
  [40, 3200, 1600, 'Custo 10 pontos à frente do progresso'],
  [40, 3200, 1200, 'Custo não passou do progresso'],
  [90, 3200, 3201, 'Custo R$ 1,00 acima do previsto'],
  [0, 3200, 0, 'Nenhum custo lançado ainda'],
  [50, 0, 0, 'Sem custo previsto'],
  [50, 0, 10, 'Custo de R$ 10,00 sem previsão'],
])('at %d% with %d planned and %d committed says "%s"', (progress, planned, spent, said) => {
  expect(describeCost(progress, cents(planned), cents(spent)).replaceAll('\u00a0', ' ')).toBe(said)
})

test('a stage row draws the tape, and the server decides if it needs attention', () => {
  const stage = { progress: 40, planned: cents(3200), committed: cents(1900) }
  const { container, rerender } = render(<Ruler layout="row" {...stage} attention />)

  const ruler = container.querySelector('.ruler')!
  expect(ruler.classList.contains('ruler-alert')).toBe(true)
  expect(ruler.classList.contains('ruler-over')).toBe(true)
  expect(text(ruler.querySelector('.ruler-note')!)).toBe(
    'Atenção: custo 19 pontos à frente do progresso',
  )
  // o desenho fica escondido de quem usa leitor de tela: os números estão em texto
  expect(ruler.querySelector('.ruler-scale')!.getAttribute('aria-hidden')).toBe('true')

  rerender(<Ruler layout="row" {...stage} />)
  expect(ruler.classList.contains('ruler-alert')).toBe(false)
  expect(text(ruler.querySelector('.ruler-note')!)).toBe('Custo 19 pontos à frente do progresso')
})

test('without money there is only the work done', () => {
  const { container } = render(<Ruler layout="hero" progress={20.65} />)

  expect(text(container)).toContain('21%do serviço feito')
  expect(container.querySelector('.ruler-read-cost')).toBeNull()
  expect(container.querySelector('.ruler-note')).toBeNull()
  expect(container.querySelector('.ruler')!.classList.contains('ruler-no-cost')).toBe(true)
})

test('a cost beyond the scale is cut in the drawing and exact in the number', () => {
  const { container } = render(
    <Ruler layout="list" progress={90} planned={cents(100)} committed={cents(250)} />,
  )

  expect(container.querySelector('.ruler')!.classList.contains('ruler-cropped')).toBe(true)
  expect(text(container)).toContain('Custo 250% do previsto')
})

test('a numeral printed on the tape only shows after the mouth passes its tick', () => {
  const { container } = render(<Ruler layout="row" progress={40} />)

  const hidden = [...container.querySelectorAll('.ruler-tape .ruler-numeral.ruler-covered')]
  expect(hidden.map((node) => node.textContent)).toEqual(['50', '60', '70', '80', '90', '100'])
})

test('two rulers never share the same hatch', () => {
  const { container } = render(
    <>
      <Ruler layout="row" progress={10} planned={100n} committed={50n} />
      <Ruler layout="row" progress={10} planned={100n} committed={50n} />
    </>,
  )
  const ids = [...container.querySelectorAll('pattern')].map((node) => node.id)
  expect(new Set(ids).size).toBe(2)
  const fills = [...container.querySelectorAll('.ruler-excess rect')].map((n) =>
    n.getAttribute('fill'),
  )
  expect(fills).toEqual(ids.map((id) => `url(#${id})`))
})

test('the tape is pulled by the keyboard one by one, and by the finger in fives', () => {
  const change = vi.fn()
  const { container } = render(
    <PullRuler label="Progresso de Alvenaria" value={40} onChange={change} />,
  )
  const field = screen.getByRole<HTMLInputElement>('slider', { name: 'Progresso de Alvenaria' })
  expect(field.getAttribute('aria-valuetext')).toBe('40% do serviço feito')

  fireEvent.change(field, { target: { value: '41' } })
  expect(change).toHaveBeenLastCalledWith(41)

  const ruler = container.querySelector('.ruler')!
  const scale = container.querySelector('.ruler-scale')!
  vi.spyOn(scale, 'getBoundingClientRect').mockReturnValue({ left: 0, width: 200 } as DOMRect)
  ruler.setPointerCapture = vi.fn()
  fireEvent.pointerDown(ruler, { button: 0, pointerId: 1, clientX: 80 })
  fireEvent.pointerMove(ruler, { pointerId: 1, clientX: 123 })
  expect(change).toHaveBeenLastCalledWith(60)
  fireEvent.pointerCancel(ruler, { pointerId: 1 })
  expect(change).toHaveBeenLastCalledWith(40) // era só a página rolando
  fireEvent.pointerMove(ruler, { pointerId: 1, clientX: 10 })
  expect(change).toHaveBeenCalledTimes(3)
})

test('a locked tape does not move', () => {
  const change = vi.fn()
  const { container } = render(
    <PullRuler label="Progresso" value={40} onChange={change} disabled />,
  )

  fireEvent.pointerDown(container.querySelector('.ruler')!, {
    button: 0,
    pointerId: 1,
    clientX: 80,
  })
  fireEvent.pointerMove(container.querySelector('.ruler')!, { pointerId: 1, clientX: 10 })

  expect(change).not.toHaveBeenCalled()
  expect(screen.getByRole<HTMLInputElement>('slider').disabled).toBe(true)
})

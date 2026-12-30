/**
 * A Régua (DESIGN_SYSTEM §1): uma trena puxada sobre uma linha de giz. A fita amarela é o serviço
 * feito; o risco de lápis, o custo comprometido; a hachura, o que o custo andou na frente. O desenho
 * é só para os olhos: os números e a frase estão sempre em texto.
 */
import {
  memo,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type Ref,
} from 'react'
import { reais } from '../lib/money'
import '../../../docs/telas/prototipos/ruler.css'
import { Icon } from './icons'

// a escala vai até 100 e reserva um trecho até 120 para o custo que estourou; além disso, um corte
const SCALE_END = 120
const PULL_END = 100
const TENS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100]
// em px: altura da fita, dos traços de 1 e de 5, base e folga do número, seta do custo
const LARGE = { tape: 48, one: 9, five: 16, numeral: 25, gap: 6, arrow: 14 }
const SMALL = { tape: 26, one: 5, five: 9, numeral: 15, gap: 4, arrow: 12 }
type Size = typeof LARGE
// atraso de cada trena na abertura: os intervalos encolhem, e da sexta em diante vão juntas
const PULL_DELAYS = [0, 70, 130, 180, 220, 250]

const share = (value: number, end: number) => (Math.min(Math.max(value, 0), end) / end) * 100
const at = (value: number, end: number) => `${share(value, end)}%`

const ratio = (planned: bigint, committed: bigint) =>
  planned > 0n ? (Number(committed) / Number(planned)) * 100 : undefined
const points = (value: number) => `${value} ${value === 1 ? 'ponto' : 'pontos'}`

/** Na troca de tela, a trena desta linha cresce até a da obra (MOTION_GUIDELINES §3). */
export function carryRuler(row: Element | null) {
  const scale = row?.querySelector<HTMLElement>('.ruler-scale')
  if (scale) scale.style.viewTransitionName = 'trena'
}

/** O que o desenho mostra, em uma frase. Se isso pede atenção, quem decide é o servidor (RN-26). */
export function describeCost(progress: number, planned: bigint, committed: bigint): string {
  if (planned === 0n) {
    return committed > 0n ? `Custo de ${reais(committed)} sem previsão` : 'Sem custo previsto'
  }
  if (committed > planned) return `Custo ${reais(committed - planned)} acima do previsto`
  if (committed === 0n) return 'Nenhum custo lançado ainda'
  const gap = Math.round(ratio(planned, committed)! - progress)
  return gap > 0 ? `Custo ${points(gap)} à frente do progresso` : 'Custo não passou do progresso'
}

/** A fita inteira, impressa até 100; o que aparece dela depende do progresso. */
const Marks = memo(function Marks({ size, end }: { size: Size; end: number }) {
  return Array.from({ length: 100 }, (_, index) => index + 1)
    .filter((value) => value % 10 !== 0)
    .map((value) => {
      const five = value % 5 === 0
      return (
        <line
          key={value}
          className={five ? 'ruler-five' : 'ruler-one'}
          x1={at(value, end)}
          x2={at(value, end)}
          y1={size.tape - (five ? size.five : size.one)}
          y2={size.tape}
        />
      )
    })
})

/** Como na trena de verdade, o número fica logo antes do traço dele. */
function Numeral({
  value,
  size,
  end,
  name,
}: {
  value: number
  size: Size
  end: number
  name: string
}) {
  return (
    <text className={name} x={at(value, end)} dx={-size.gap} y={size.numeral}>
      {value}
    </text>
  )
}

type Layout = 'hero' | 'row' | 'list' | 'pull'

function Scale({
  size,
  end,
  progress,
  spent,
  ref,
}: {
  size: Size
  end: number
  progress: number
  spent: number | undefined
  ref?: Ref<HTMLDivElement>
}) {
  const hatch = `hatch-${useId().replace(/[^a-z0-9]/gi, '')}`
  const covered = Math.max(progress, spent ?? 0)
  const large = size === LARGE
  const cost = { transform: `translateX(${at(spent ?? 0, end)})` }
  const heights = { '--ruler-tape': `${size.tape}px`, '--ruler-arrow': `${size.arrow}px` }
  const bottom = size.tape + 8
  // a ordem é a das camadas: a fita cobre a hachura e o risco quando passa por eles
  return (
    <div ref={ref} className="ruler-scale" aria-hidden="true" style={heights as CSSProperties}>
      <svg className="ruler-chalk">
        <line x1={0} x2={at(100, end)} y1={size.tape - 1} y2={size.tape - 1} />
        {TENS.slice(0, -1).map((value) => (
          <line
            key={value}
            className="ruler-tick"
            x1={at(value, end)}
            x2={at(value, end)}
            y1={size.tape - size.five + 3}
            y2={size.tape - 1}
          />
        ))}
        {(large ? TENS : [100]).map((value) => (
          <Numeral
            key={value}
            value={value}
            size={size}
            end={end}
            name={value - 8 < covered ? 'ruler-ghost ruler-covered' : 'ruler-ghost'}
          />
        ))}
      </svg>
      <div
        className="ruler-excess"
        style={{ clipPath: `inset(0 ${100 - share(spent ?? 0, end)}% 0 0)` }}
      >
        <svg>
          <pattern
            id={hatch}
            width={6}
            height={6}
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line x1={0} x2={0} y1={0} y2={6} />
          </pattern>
          <rect width="100%" height="100%" fill={`url(#${hatch})`} />
        </svg>
      </div>
      <div className="ruler-slide ruler-cost" style={cost}>
        <svg width={16} height={size.tape}>
          <line x1={8} x2={8} y1={0} y2={size.tape} />
        </svg>
      </div>
      <div
        className="ruler-tape"
        style={{ clipPath: `inset(0 ${100 - share(progress, end)}% 0 0)` }}
      >
        <svg>
          <Marks size={size} end={end} />
          {TENS.map((value) => (
            <line
              key={value}
              className="ruler-ten"
              x1={at(value, end)}
              x2={at(value, end)}
              y1={0}
              y2={size.tape}
            />
          ))}
          {TENS.map((value) => (
            // a boca da trena nunca corta um número ao meio
            <Numeral
              key={value}
              value={value}
              size={size}
              end={end}
              name={[
                'ruler-numeral',
                value === 100 && 'ruler-hundred',
                value > progress && 'ruler-covered',
              ]
                .filter(Boolean)
                .join(' ')}
            />
          ))}
        </svg>
      </div>
      <svg className="ruler-end">
        <line x1={at(100, end)} x2={at(100, end)} y1={0} y2={bottom} />
      </svg>
      <i className="ruler-hook" />
      <div
        className="ruler-slide ruler-lip"
        style={{ transform: `translateX(${at(progress, end)})` }}
      >
        <i />
      </div>
      <svg className="ruler-cut" width={20} height={bottom}>
        <path d={`M2 ${bottom} 10 0M10 ${bottom} 18 0`} />
      </svg>
      <div className="ruler-slide ruler-cost ruler-tip" style={cost}>
        <svg width={16} height={size.tape + size.arrow}>
          <line x1={8} x2={8} y1={size.tape - size.five} y2={size.tape + 2} />
          <path d={`M8 ${size.tape + 1} 15 ${size.tape + size.arrow}H1Z`} />
        </svg>
      </div>
    </div>
  )
}

/** Prende a leitura à ponta que ela descreve; perto do fim, ela vira para a esquerda. */
function Reading({
  kind,
  value,
  end,
  children,
}: {
  kind: 'done' | 'cost'
  value: number
  end: number
  children: React.ReactNode
}) {
  const place = share(value, end)
  const flipped = place > 50
  const style = {
    [flipped ? 'marginRight' : 'marginLeft']: `${flipped ? 100 - place : place}%`,
    '--ruler-at': place,
  }
  return (
    <p
      className={`ruler-read ruler-read-${kind} num${flipped ? ' ruler-read-flipped' : ''}`}
      style={style as CSSProperties}
    >
      <b>{Math.round(value)}%</b>
      <span>{children}</span>
    </p>
  )
}

type Props = {
  layout: Layout
  progress: number
  /** Em centavos. Sem previsto, a trena mostra só o serviço (é a única que o campo vê). */
  planned?: bigint
  committed?: bigint
  /** Só na trena de uma etapa: na obra inteira, o aviso diz qual delas (RN-26). */
  attention?: boolean
  /** Puxada do zero ao abrir a tela, na ordem em que aparece. */
  pull?: number | false
  scaleRef?: Ref<HTMLDivElement>
  handlers?: Record<string, unknown>
}

export function Ruler({
  layout,
  progress,
  planned,
  committed = 0n,
  attention = false,
  pull = 0,
  scaleRef,
  handlers,
}: Props) {
  const host = useRef<HTMLDivElement>(null)
  const large = layout === 'hero' || layout === 'pull'
  const end = layout === 'pull' ? PULL_END : SCALE_END
  const cost = planned === undefined ? undefined : ratio(planned, committed)
  // risco no zero é só ruído: a frase já diz que não há custo
  const spent = committed > 0n ? cost : undefined
  const said = planned === undefined ? null : describeCost(progress, planned, committed)

  // só na abertura, e só o que já aparece: quem rola a página encontra o resto no lugar
  useLayoutEffect(() => {
    const node = host.current
    if (!node || pull === false || !node.getAnimations) return
    const { top, height } = node.getBoundingClientRect()
    if (height === 0 || top >= window.innerHeight) return
    const delay = PULL_DELAYS[Math.min(pull, PULL_DELAYS.length - 1)]
    node.style.setProperty('--pull-delay', `${delay}ms`)
    node.classList.add('ruler-pulling')
    const moves = node.getAnimations({ subtree: true }).map((move) => move.finished)
    void Promise.allSettled(moves).then(() => node.classList.remove('ruler-pulling'))
    // uma vez por tela
  }, [])

  const names = [
    'ruler',
    attention && 'ruler-alert',
    attention && layout === 'row' && 'ruler-over',
    spent !== undefined && spent <= progress && 'ruler-behind',
    progress === 0 && 'ruler-empty',
    spent === undefined && 'ruler-no-cost',
    (spent ?? 0) > SCALE_END && 'ruler-cropped',
  ]
  return (
    <div ref={host} className={names.filter(Boolean).join(' ')} data-layout={layout} {...handlers}>
      {large && (
        <Reading kind="done" value={progress} end={end}>
          {layout === 'pull' ? 'feito' : 'do serviço feito'}
        </Reading>
      )}
      <Scale
        ref={scaleRef}
        size={large ? LARGE : SMALL}
        end={end}
        progress={progress}
        spent={spent}
      />
      {layout === 'hero' && cost !== undefined && (
        <Reading kind="cost" value={cost} end={end}>
          do custo <span className="ruler-wide">previsto </span>já comprometido
        </Reading>
      )}
      {layout === 'list' && (
        <p className="ruler-values num">
          <span>
            <i className="ruler-key-done" />
            Feito {Math.round(progress)}%
          </span>
          {cost !== undefined && (
            <span>
              <i className="ruler-key-cost" />
              Custo {Math.round(cost)}% do previsto
            </span>
          )}
        </p>
      )}
      {layout === 'row' && said && (
        <p className="ruler-note num">
          {attention ? (
            <>
              <Icon name="atencao" />
              <span>Atenção: {said.charAt(0).toLowerCase() + said.slice(1)}</span>
            </>
          ) : (
            said
          )}
        </p>
      )}
    </div>
  )
}

const STEP = 5

/**
 * A trena que se puxa: informar o progresso é levar a boca dela até onde o serviço chegou. O dedo
 * para de 5 em 5; o teclado usa o campo de verdade, que fica por baixo, de 1 em 1.
 */
export function PullRuler({
  label,
  value,
  disabled = false,
  onChange,
  onRelease,
}: {
  label: string
  value: number
  disabled?: boolean
  onChange: (value: number) => void
  /** Soltou a trena, ou saiu do campo: hora de gravar. O valor vem junto: a tela pode atrasar. */
  onRelease?: (value: number) => void
}) {
  const scale = useRef<HTMLDivElement>(null)
  const before = useRef<number>(null)
  const [dragging, setDragging] = useState(false)

  function valueAt(clientX: number): number {
    const { left, width } = scale.current!.getBoundingClientRect()
    const place = Math.min(Math.max((clientX - left) / width, 0), 1)
    return Math.round((place * 100) / STEP) * STEP
  }

  const handlers = {
    onPointerDown(event: PointerEvent<HTMLDivElement>) {
      if (disabled || event.button !== 0 || before.current !== null) return
      before.current = value
      event.currentTarget.setPointerCapture(event.pointerId)
    },
    onPointerMove(event: PointerEvent) {
      if (before.current === null) return
      setDragging(true)
      onChange(valueAt(event.clientX))
    },
    onPointerUp(event: PointerEvent) {
      if (before.current === null) return
      before.current = null
      setDragging(false)
      const last = valueAt(event.clientX)
      onChange(last)
      onRelease?.(last)
    },
    // o navegador ficou com o gesto, em geral para rolar a página: a trena volta para onde estava
    onPointerCancel() {
      if (before.current === null) return
      setDragging(false)
      onChange(before.current)
      before.current = null
    },
  }

  return (
    <div className={dragging ? 'pull ruler-dragging' : 'pull'}>
      <Ruler layout="pull" progress={value} pull={false} scaleRef={scale} handlers={handlers} />
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={value}
        disabled={disabled}
        aria-label={label}
        aria-valuetext={`${value}% do serviço feito`}
        onChange={(event) => onChange(Number(event.target.value))}
        onBlur={(event) => onRelease?.(Number(event.target.value))}
        onKeyUp={(event) => event.key === 'Enter' && onRelease?.(Number(event.currentTarget.value))}
      />
    </div>
  )
}

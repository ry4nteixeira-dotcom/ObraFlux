// Desenha a Régua: uma trena puxada sobre uma linha de giz. É protótipo da Fase 1, não código do
// produto.
//
//   data-progress      progresso, de 0 a 100 (obrigatório)
//   data-planned       custo previsto, em reais ("3200.00"); sem ele, mostra só o progresso
//   data-committed     custo comprometido, em reais
//   data-name          nome da obra ou etapa (só no formato padrão)
//   data-level="work"  linha de obra: o alerta vem das etapas (RN-26), em data-alert-stage
//   data-layout="hero" a obra inteira, grande, com cada leitura presa à sua ponta
//   data-layout="row"  só o desenho e a frase, para linha de tabela que já traz nome e números
//   data-layout="list" o desenho e os dois números, para lista em que a linha explica o motivo
//   data-layout="pull" a trena que se puxa com o dedo (ruler-input.js): grande, sem custo, até 100
//
// Depois de mudar um desses atributos, dispare "ruler:update" no elemento: a trena vai do valor
// antigo ao novo. Quem criar réguas por script dispara "ruler:draw" no documento.
//
// Ao abrir a tela, as trenas que já aparecem são puxadas do zero até a leitura (MOTION_GUIDELINES §3).
;(() => {
  const SVG = 'http://www.w3.org/2000/svg'
  // a escala vai até 100 e reserva um trecho até 120; além disso, marca de corte. Sem custo, não há
  // o que reservar
  const SCALE_END = 120
  const PULL_END = 100
  const TENS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100]
  // medidas em px: altura da fita, dos traços de 1 e de 5, base e folga do número, seta do custo
  const LARGE = { tape: 48, one: 9, five: 16, numeral: 25, gap: 6, arrow: 14 }
  const SMALL = { tape: 26, one: 5, five: 9, numeral: 15, gap: 4, arrow: 12 }
  const ALERT_ICON = 'M10 3 18 17H2L10 3Zm0 5v4m0 2.5v.5'
  // atraso de cada trena na abertura: os intervalos encolhem, e da sexta em diante vão juntas
  const PULL_DELAYS = [0, 70, 130, 180, 220, 250]
  const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

  const share = (value, end) => (Math.min(Math.max(value, 0), end) / end) * 100
  const at = (value, end) => `${share(value, end)}%`
  const toCents = (text) => Math.round(Number(text) * 100)
  const reais = (cents) => money.format(cents / 100)
  const points = (value) => `${value} ${value === 1 ? 'ponto' : 'pontos'}`

  function element(tag, className, ...children) {
    const node = document.createElement(tag)
    if (className) node.className = className
    node.append(...children)
    return node
  }

  function shape(tag, attributes, text) {
    const node = document.createElementNS(SVG, tag)
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value)
    if (text !== undefined) node.textContent = text
    return node
  }

  const upright = (className, value, end, y1, y2) =>
    shape('line', { class: className, x1: at(value, end), x2: at(value, end), y1, y2 })

  // como na trena de verdade, o número fica logo antes do traço dele
  const numeral = (className, value, end, size) =>
    shape('text', { class: className, x: at(value, end), dx: -size.gap, y: size.numeral }, value)

  /** A linha de giz de 0 a 100, que aparece onde a trena ainda não chegou. */
  function drawChalk(size, end) {
    const svg = shape('svg', { class: 'ruler-chalk' })
    svg.append(shape('line', { x1: 0, x2: at(100, end), y1: size.tape - 1, y2: size.tape - 1 }))
    const shown = size === LARGE ? TENS : [100]
    for (const value of TENS.slice(0, -1)) {
      svg.append(upright('ruler-tick', value, end, size.tape - size.five + 3, size.tape - 1))
    }
    for (const value of shown) {
      const label = numeral('ruler-ghost', value, end, size)
      label.dataset.value = value
      svg.append(label)
    }
    return svg
  }

  /** A fita inteira, impressa até 100; o que aparece dela depende do progresso. */
  function drawTape(size, end) {
    const svg = shape('svg', {})
    for (let value = 1; value <= 100; value++) {
      if (value % 10 === 0) {
        const name = value === 100 ? 'ruler-numeral ruler-hundred' : 'ruler-numeral'
        svg.append(upright('ruler-ten', value, end, 0, size.tape), numeral(name, value, end, size))
      } else if (value % 5 === 0) {
        svg.append(upright('ruler-five', value, end, size.tape - size.five, size.tape))
      } else {
        svg.append(upright('ruler-one', value, end, size.tape - size.one, size.tape))
      }
    }
    return element('div', 'ruler-tape', svg)
  }

  /** O trecho em que o custo passou do serviço, hachurado como a sobra de um corte. */
  let patterns = 0
  function drawExcess() {
    const id = `ruler-hatch-${++patterns}`
    const pattern = shape('pattern', {
      id,
      width: 6,
      height: 6,
      patternUnits: 'userSpaceOnUse',
      patternTransform: 'rotate(45)',
    })
    pattern.append(shape('line', { x1: 0, x2: 0, y1: 0, y2: 6 }))
    const svg = shape('svg', {})
    svg.append(pattern, shape('rect', { width: '100%', height: '100%', fill: `url(#${id})` }))
    return element('div', 'ruler-excess', svg)
  }

  /** O risco inteiro fica embaixo da fita; por cima dela só passam o pé do risco e a seta. */
  function drawCost(size) {
    const line = shape('svg', { width: 16, height: size.tape })
    line.append(shape('line', { x1: 8, x2: 8, y1: 0, y2: size.tape }))
    const tip = shape('svg', { width: 16, height: size.tape + size.arrow })
    tip.append(
      shape('line', { x1: 8, x2: 8, y1: size.tape - size.five, y2: size.tape + 2 }),
      shape('path', { d: `M8 ${size.tape + 1} 15 ${size.tape + size.arrow}H1Z` }),
    )
    return [
      element('div', 'ruler-slide ruler-cost', line),
      element('div', 'ruler-slide ruler-cost ruler-tip', tip),
    ]
  }

  /** Dois traços no fim da escala: o custo continua além do que cabe. */
  function drawCut(size) {
    const svg = shape('svg', { class: 'ruler-cut', width: 20, height: size.tape + 8 })
    const bottom = size.tape + 8
    svg.append(shape('path', { d: `M2 ${bottom} 10 0M10 ${bottom} 18 0` }))
    return svg
  }

  // devolve a frase e se ela pede atenção (RN-26)
  function judge({ level, alertStage, progress, planned, committed }) {
    if (level === 'work' && alertStage) {
      return { alert: true, text: `Atenção na etapa ${alertStage}` }
    }
    if (planned === 0) {
      return committed > 0
        ? { alert: true, text: `Atenção: ${reais(committed)} de custo sem previsão` }
        : { alert: false, text: 'Sem custo previsto' }
    }
    if (level !== 'work' && committed > planned) {
      const excess = reais(committed - planned)
      return { alert: true, text: `Atenção: custo ${excess} acima do previsto` }
    }
    if (committed === 0) return { alert: false, text: 'Nenhum custo lançado ainda' }
    // arredonda antes de comparar: 10 pontos exatos não são "mais de 10"
    const gap = Math.round(((committed / planned) * 100 - progress) * 1e4) / 1e4
    if (gap <= 0) return { alert: false, text: 'Custo não passou do progresso' }
    const phrase = `custo ${points(Math.round(gap))} à frente do progresso`
    if (level !== 'work' && gap > 10) return { alert: true, text: `Atenção: ${phrase}` }
    return { alert: false, text: phrase[0].toUpperCase() + phrase.slice(1) }
  }

  function read({ dataset }) {
    const withMoney = dataset.planned !== undefined
    const planned = withMoney ? toCents(dataset.planned) : 0
    const committed = withMoney ? toCents(dataset.committed) : 0
    return {
      level: dataset.level,
      alertStage: dataset.alertStage,
      progress: Number(dataset.progress),
      planned,
      committed,
      withMoney,
      cost: planned > 0 ? (committed / planned) * 100 : undefined,
    }
  }

  /** Prende a leitura à ponta que ela descreve; perto do fim, ela vira para a esquerda. */
  function anchor(node, value, end) {
    const flipped = share(value, end) > 50
    node.classList.toggle('ruler-read-flipped', flipped)
    node.style.marginLeft = flipped ? '' : at(value, end)
    node.style.marginRight = flipped ? `${100 - share(value, end)}%` : ''
    node.style.setProperty('--ruler-at', share(value, end))
  }

  function readings(host, end) {
    const done = element('p', 'ruler-read ruler-read-done num')
    const cost = element('p', 'ruler-read ruler-read-cost num')
    const update = ({ progress, cost: spent }) => {
      done.replaceChildren(
        element('b', '', `${Math.round(progress)}%`),
        element('span', '', host.dataset.layout === 'pull' ? 'feito' : 'do serviço feito'),
      )
      anchor(done, progress, end)
      cost.hidden = spent === undefined
      if (cost.hidden) return
      cost.replaceChildren(
        element('b', '', `${Math.round(spent)}%`),
        element(
          'span',
          '',
          'do custo ',
          element('span', 'ruler-wide', 'previsto '),
          'já comprometido',
        ),
      )
      anchor(cost, spent, end)
    }
    host.prepend(done)
    host.append(cost)
    return update
  }

  function heading(host) {
    const amounts = element('p', 'ruler-amounts num')
    host.prepend(
      element('div', 'ruler-head', element('h3', 'ruler-name', host.dataset.name), amounts),
    )
    return ({ planned, committed }) => {
      amounts.hidden = planned === 0 && committed === 0
      amounts.textContent =
        planned > 0 ? `${reais(committed)} de ${reais(planned)}` : reais(committed)
    }
  }

  function keys(host) {
    const values = element('p', 'ruler-values num')
    host.append(values)
    return ({ progress, cost }) => {
      const done = element(
        'span',
        '',
        element('i', 'ruler-key-done'),
        `Feito ${Math.round(progress)}%`,
      )
      values.replaceChildren(done)
      if (cost === undefined) return
      const text = `Custo ${Math.round(cost)}% do previsto`
      values.append(element('span', '', element('i', 'ruler-key-cost'), text))
    }
  }

  function sentence(host) {
    const note = element('p', 'ruler-note num')
    host.append(note)
    return (state) => {
      note.hidden = !state.withMoney
      if (note.hidden) return
      const { alert, text } = judge(state)
      host.classList.toggle('ruler-alert', alert)
      // na linha da obra o problema é de uma etapa: o risco dela não muda de cor
      host.classList.toggle('ruler-over', alert && state.level !== 'work')
      if (!alert) {
        note.textContent = text
        return
      }
      const icon = shape('svg', { class: 'icon', viewBox: '0 0 20 20', 'aria-hidden': 'true' })
      icon.append(shape('path', { d: ALERT_ICON }))
      note.replaceChildren(icon, element('span', '', text))
    }
  }

  function draw(host) {
    const { layout } = host.dataset
    const large = layout === 'hero' || layout === 'pull'
    const size = large ? LARGE : SMALL
    const limit = layout === 'pull' ? PULL_END : SCALE_END
    const chalk = drawChalk(size, limit)
    const excess = drawExcess()
    const tape = drawTape(size, limit)
    const lip = element('div', 'ruler-slide ruler-lip', element('i'))
    const [cost, tip] = drawCost(size)
    const end = shape('svg', { class: 'ruler-end' })
    end.append(upright('', 100, limit, 0, size.tape + 8))

    const scale = element('div', 'ruler-scale')
    scale.setAttribute('aria-hidden', 'true')
    scale.style.setProperty('--ruler-tape', `${size.tape}px`)
    scale.style.setProperty('--ruler-arrow', `${size.arrow}px`)
    // a ordem é a das camadas: a fita cobre a hachura e o risco quando passa por eles
    scale.append(
      chalk,
      excess,
      cost,
      tape,
      end,
      element('i', 'ruler-hook'),
      lip,
      drawCut(size),
      tip,
    )

    const text = []
    const update = () => {
      const state = read(host)
      const { progress, committed } = state
      // risco no zero é só ruído: a frase já diz que não há custo
      const spent = committed > 0 ? state.cost : undefined
      const covered = Math.max(progress, spent ?? 0)
      tape.style.clipPath = `inset(0 ${100 - share(progress, limit)}% 0 0)`
      lip.style.transform = `translateX(${at(progress, limit)})`
      excess.style.clipPath = `inset(0 ${100 - share(spent ?? 0, limit)}% 0 0)`
      for (const part of [cost, tip]) part.style.transform = `translateX(${at(spent ?? 0, limit)})`
      host.classList.toggle('ruler-behind', spent !== undefined && spent <= progress)
      host.classList.toggle('ruler-empty', progress === 0)
      host.classList.toggle('ruler-no-cost', spent === undefined)
      host.classList.toggle('ruler-cropped', (spent ?? 0) > SCALE_END)
      for (const label of chalk.querySelectorAll('.ruler-ghost')) {
        label.classList.toggle('ruler-covered', Number(label.dataset.value) - 8 < covered)
      }
      // a boca da trena nunca corta um número ao meio: ele só aparece quando ela passa do traço dele
      for (const label of tape.querySelectorAll('.ruler-numeral')) {
        label.classList.toggle('ruler-covered', Number(label.textContent) > progress)
      }
      for (const part of text) part(state)
    }

    host.append(scale)
    if (large) text.push(readings(host, limit))
    else if (layout === 'list') text.push(keys(host))
    else if (layout === 'row') text.push(sentence(host))
    else text.push(heading(host), keys(host), sentence(host))
    update()
    host.addEventListener('ruler:update', update)
  }

  /** Puxa a trena do zero. O movimento é do CSS; a classe sai no fim, para ele não se repetir. */
  function pull(host, delay) {
    host.style.setProperty('--pull-delay', `${delay}ms`)
    host.classList.add('ruler-pulling')
    const moves = host.getAnimations({ subtree: true }).map((move) => move.finished)
    void Promise.allSettled(moves).then(() => host.classList.remove('ruler-pulling'))
  }

  function drawAll() {
    const fresh = [...document.querySelectorAll('.ruler:not([data-drawn])')]
    for (const host of fresh) {
      host.dataset.drawn = ''
      draw(host)
    }
    return fresh
  }

  /** Só na abertura, e só o que já aparece: quem rola a página encontra o resto no lugar. */
  function open() {
    const seen = drawAll().filter((host) => {
      const { top, height } = host.getBoundingClientRect()
      return height > 0 && top < innerHeight
    })
    seen.forEach((host, index) => pull(host, PULL_DELAYS[Math.min(index, PULL_DELAYS.length - 1)]))
  }

  document.addEventListener('ruler:draw', drawAll)
  open()
})()

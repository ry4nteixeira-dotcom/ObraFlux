// Apoio dos protótipos: montar elementos e escrever dinheiro, datas e porcentagens em português.
// "Hoje" é fixo para as telas contarem a mesma história: terça-feira, 29/12/2026.
const Apoio = (() => {
  const TODAY = '2026-12-29'
  const SVG = 'http://www.w3.org/2000/svg'
  const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
  const percent = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })

  /** el('p.text-caption.num', { hidden: true }, 'texto', outroElemento) */
  function el(name, props, ...children) {
    const [tag, ...classes] = name.split('.')
    const node = document.createElement(tag)
    if (classes.length > 0) node.className = classes.join(' ')
    for (const [key, value] of Object.entries(props ?? {})) {
      if (value === undefined || value === null || value === false) continue
      if (key === 'on') {
        for (const [event, run] of Object.entries(value)) node.addEventListener(event, run)
      } else if (key === 'data') {
        Object.assign(node.dataset, value)
      } else {
        node.setAttribute(key, value === true ? '' : value)
      }
    }
    node.append(...children.flat().filter((child) => child || child === 0))
    return node
  }

  function icon(name) {
    const svg = document.createElementNS(SVG, 'svg')
    svg.setAttribute('class', 'icon')
    svg.setAttribute('aria-hidden', 'true')
    const use = document.createElementNS(SVG, 'use')
    use.setAttribute('href', `#i-${name}`)
    svg.append(use)
    return svg
  }

  const reais = (cents) => money.format(cents / 100)
  const date = (iso) => iso.split('-').reverse().join('/')
  /** Dias de hoje até a data; negativo quando ela já passou. */
  const daysUntil = (iso) => Math.round((Date.parse(iso) - Date.parse(TODAY)) / 86_400_000)
  const days = (count) => `${count} ${count === 1 ? 'dia' : 'dias'}`

  /** Realça o valor que acabou de mudar, para o olho achar o que a edição alterou. */
  function fresh(node) {
    node.classList.remove('is-fresh')
    void node.offsetWidth // recomeça a animação se o valor mudar de novo
    node.classList.add('is-fresh')
  }

  return { TODAY, el, icon, reais, percent: (n) => `${percent.format(n)}%`, date, daysUntil, days, fresh }
})()

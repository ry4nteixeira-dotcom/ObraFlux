// Composição B do painel: uma obra por vez. A primeira da fila ocupa a moldura, com o motivo em uma
// frase; escolher outra puxa a mesma trena até o valor dela.
;(() => {
  const { el, percent, date } = Apoio
  const { fill, marginOf, measured, needsMe, ruler, sharedParts, title, worksFor } = Painel
  const focus = document.getElementById('foco')
  const queue = document.getElementById('fila')
  const calm = document.getElementById('em-dia')
  const calmHead = document.getElementById('h-em-dia')
  const tape = document.getElementById('trena')
  const LISTED = 5

  /** Junta os motivos numa frase só: "A etapa X passou R$ 2,00 do previsto, e a entrega venceu." */
  function sentence({ reasons }) {
    const said = reasons.map((reason) => reason.said)
    const joined = said.length > 1 ? `${said.slice(0, -1).join(', ')}, e ${said.at(-1)}` : said[0]
    return `${joined[0].toUpperCase()}${joined.slice(1)}.`
  }

  function show(work) {
    document.getElementById('foco-nome').textContent = work.name
    document.getElementById('foco-motivo').textContent = sentence(work)
    document.getElementById('foco-margem').replaceChildren(
      el('dt', null, 'Margem projetada'),
      ...marginOf(work).filter(Boolean),
    )
    document.getElementById('foco-entrega').textContent = date(work.due)
    document.getElementById('foco-medida').textContent = measured(work)
    Object.assign(tape.dataset, ruler(work, 'hero').dataset)
    tape.dispatchEvent(new Event('ruler:update'))
    // só a obra do cenário de referência tem tela
    const opens = work.name === 'Reforma do apartamento 302'
    document.getElementById('abrir').href = opens ? 'obra.html' : '#conteudo'
    for (const tab of queue.querySelectorAll('button')) {
      tab.setAttribute('aria-pressed', String(tab.dataset.name === work.name))
    }
  }

  function queued(work) {
    const kinds = [...new Set(work.reasons.map(({ kind }) => kind))]
    const short = { custo: 'Custo', prazo: 'Prazo' }
    const why = kinds.map((kind, index) => (index === 0 ? short[kind] : kind)).join(' e ')
    return el(
      'li',
      null,
      el(
        'button',
        { type: 'button', data: { name: work.name }, on: { click: () => show(work) } },
        el('span.queue-name', null, work.name),
        el('span.queue-why', null, why),
      ),
    )
  }

  function calmRow(work) {
    return el(
      'li.calm-row',
      null,
      el(
        'div.work-name',
        null,
        el('h3.text-title-3', null, el('a', { href: '#conteudo' }, work.name)),
        el('p.text-caption.num', null, `Entrega ${date(work.due)}`),
        el(
          'p.text-caption.num',
          null,
          work.measured ? `Progresso de ${date(work.measured)}` : 'Ainda não começou',
        ),
      ),
      el(
        'dl.calm-numbers.num',
        null,
        el('div', null, el('dt', null, 'Feito'), el('dd', null, `${Math.round(work.progress)}%`)),
        el(
          'div',
          null,
          el('dt', null, 'Margem'),
          el(
            'dd',
            null,
            work.margin === undefined
              ? el('span.text-caption', null, 'Sem valor contratado')
              : percent(work.margin),
          ),
        ),
      ),
    )
  }

  document.addEventListener('proto:state', ({ detail }) => {
    const works = worksFor(detail.situacao)
    const urgent = works.filter(needsMe)
    const rest = works.filter((work) => !needsMe(work))
    document.getElementById('titulo').textContent = title(detail, urgent.length)
    if (urgent.length === 0) focus.hidden = true
    queue.hidden = urgent.length < 2
    queue.replaceChildren(...urgent.slice(0, LISTED).map(queued))
    if (urgent.length > LISTED) {
      const others = urgent.length - LISTED
      queue.append(el('li', null, el('a.queue-more', { href: '#conteudo' }, `Ver as outras ${others}`)))
    }
    if (urgent.length > 0) show(urgent[0])
    calmHead.textContent = `${rest.length} em dia`
    fill(calm, rest, calmRow, 10)
    sharedParts(detail)
  })
})()

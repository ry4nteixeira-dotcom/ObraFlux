// Composição A do painel: todas as obras na mesma escala, uma embaixo da outra.
;(() => {
  const { el } = Apoio
  const {
    alert,
    byMargin,
    fill,
    marginOf,
    measured,
    needsMe,
    ruler,
    sharedParts,
    title,
    worksFor,
  } = Painel
  const attention = document.getElementById('atencao')
  const calm = document.getElementById('em-dia')
  const calmHead = document.getElementById('h-em-dia')
  const order = document.getElementById('ordem')
  let state = {}

  /** Só a obra do cenário de referência tem tela; a trena da linha vira a trena dela. */
  function link(work) {
    const opens = work.name === 'Reforma do apartamento 302'
    const node = el('a', { href: opens ? 'obra.html' : '#conteudo' }, work.name)
    if (!opens) return node
    node.addEventListener('click', () => {
      const scale = node.closest('.work-row').querySelector('.ruler-scale')
      scale.style.viewTransitionName = 'trena'
      sessionStorage.setItem('trena', '1')
    })
    return node
  }

  function row(work) {
    const why = work.reasons.map(({ text }) => alert(text))
    const item = el(
      'li.work-row',
      null,
      el(
        'div.work-name',
        null,
        el('h3.text-title-3', null, link(work)),
        el('p.text-caption', null, work.client),
        el('p.text-caption', null, `Entrega ${Apoio.date(work.due)}`),
      ),
      el(
        'div.work-measure',
        null,
        ruler(work, 'list'),
        el('p.work-date.text-caption.num', null, measured(work)),
        why.length > 0 && el('ul.reasons', null, why),
      ),
      el('dl.work-margin', null, el('dt', null, 'Margem projetada'), marginOf(work)),
    )
    // cada obra tem nome próprio na troca de ordem: dá para ver para onde ela foi
    item.style.viewTransitionName = `obra-${work.name.replace(/[^\p{L}\d]+/gu, '-')}`
    return item
  }

  function render() {
    const works = worksFor(state.situacao)
    const urgent = works.filter(needsMe)
    const byAttention = order.querySelector(':checked').value === 'atencao'
    const first = byAttention ? urgent : works
    const rest = byAttention ? works.filter((work) => !needsMe(work)) : []
    document.getElementById('titulo').textContent = title(state, urgent.length)
    fill(attention, first.sort(byMargin), row, 10)
    calmHead.hidden = rest.length === 0
    calmHead.textContent = `${rest.length} em dia`
    fill(calm, rest, row, 10)
  }

  order.addEventListener('change', () => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    if (still || !document.startViewTransition) {
      render()
      return
    }
    const root = document.documentElement
    root.classList.add('is-sorting')
    void document.startViewTransition(render).finished.finally(() => root.classList.remove('is-sorting'))
  })

  document.addEventListener('proto:state', ({ detail }) => {
    state = detail
    render()
    sharedParts(detail)
  })
})()

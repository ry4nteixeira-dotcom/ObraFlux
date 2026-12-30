// Composição B da proposta: a resposta primeiro, na capa; os detalhes abrem por etapa, na folha.
;(() => {
  const { el, reais, date, icon } = Apoio
  const { itemsTable, priceOf, proposalFor, totals } = Proposta
  const get = (id) => document.getElementById(id)

  document.addEventListener('proto:state', ({ detail }) => {
    const proposal = proposalFor(detail.situacao)
    get('titulo').textContent = proposal.title
    get('titulo').classList.toggle('is-long', proposal.title.length > 60)
    get('cliente').textContent = proposal.client
    get('numero').textContent = `${proposal.number}, revisão ${proposal.revision}`
    get('tipo').textContent = proposal.deduction ? 'Supressão' : 'Proposta'
    get('validade').textContent = date(proposal.valid)
    get('etapas').replaceChildren(
      ...proposal.stages.map((stage, index) =>
        el(
          'details.stage-fold',
          { open: index === 0 },
          el(
            'summary',
            null,
            el('span.text-title-3', null, stage.name),
            el('span.num', null, reais(priceOf(stage.items))),
            icon('abrir'),
          ),
          itemsTable(stage),
        ),
      ),
    )
    get('totais').replaceChildren(...totals(proposal).rows)
    get('condicoes').textContent = proposal.terms
  })

  // no papel, tudo aberto; depois de imprimir, cada etapa volta a ser como estava
  let closed = []
  window.addEventListener('beforeprint', () => {
    closed = [...document.querySelectorAll('.stage-fold:not([open])')]
    for (const fold of closed) fold.open = true
  })
  window.addEventListener('afterprint', () => {
    for (const fold of closed) fold.open = false
  })
  get('imprimir').prepend(icon('imprimir'))
})()

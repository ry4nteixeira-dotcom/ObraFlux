// Composição A da proposta: um documento, lido do começo ao fim, com o aceite no pé.
;(() => {
  const { el, reais, date, icon } = Apoio
  const { itemsTable, priceOf, proposalFor, totals } = Proposta
  const get = (id) => document.getElementById(id)
  const bar = get('barra')

  document.addEventListener('proto:state', ({ detail }) => {
    const proposal = proposalFor(detail.situacao)
    const sum = totals(proposal)
    get('titulo').textContent = proposal.title
    get('titulo').classList.toggle('is-long', proposal.title.length > 60)
    get('cliente').textContent = proposal.client
    get('numero').textContent = `${proposal.number}, revisão ${proposal.revision}`
    get('tipo').textContent = proposal.deduction ? 'Supressão' : 'Proposta'
    get('enviada').textContent = date(proposal.sent)
    get('validade').textContent = date(proposal.valid)
    get('etapas').replaceChildren(
      ...proposal.stages.map((stage) =>
        el(
          'section.proposal-block',
          null,
          el(
            'div.stage-head',
            null,
            el('h2.text-title-2', null, stage.name),
            el('p', null, reais(priceOf(stage.items))),
          ),
          itemsTable(stage),
        ),
      ),
    )
    get('totais').replaceChildren(...sum.rows)
    get('condicoes').textContent = proposal.terms
    get('barra-total').textContent = sum.text
  })

  // a barra do celular existe enquanto o aceite não está à vista
  new IntersectionObserver(([entry]) => bar.classList.toggle('is-away', entry.isIntersecting)).observe(
    get('acordo'),
  )
  get('imprimir').prepend(icon('imprimir'))
})()

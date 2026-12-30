// Composição B de "Hoje": a etapa primeiro. Cada etapa guarda a trena dela e quem trabalhou nela.
;(() => {
  const { el, icon } = Apoio
  const { crowded, stepper, tape, total, written } = Hoje
  const holder = document.getElementById('etapas')
  let opened = null

  function teamText(item) {
    const count = Hoje.day.crew.filter((who) => who.logs[item.id]).length
    const days = Hoje.day.crew.reduce((sum, who) => sum + (who.logs[item.id] ?? 0), 0)
    if (count === 0) return 'Ninguém marcado'
    return `${count} ${count === 1 ? 'pessoa' : 'pessoas'}, ${written(days)} ${days > 1 ? 'diárias' : 'diária'}`
  }

  function team(item, onChange) {
    const { crew } = Hoje.day
    if (crew.length === 0) {
      return el('p.crew-empty', null, 'Ninguém foi atribuído a esta obra. Adicione quem trabalhou hoje.')
    }
    return el(
      'ul.crew-list',
      null,
      crew.map((who) => {
        const elsewhere = total(who) - (who.logs[item.id] ?? 0)
        return el(
          'li.crew-row',
          null,
          el(
            'div.crew-name',
            null,
            el('b', null, who.name),
            el('span.text-caption', null, who.trade),
            elsewhere > 0 &&
              el('span.text-caption', null, `Tem ${written(elsewhere)} em outra etapa hoje`),
          ),
          stepper(who, item, onChange),
          crowded(who),
        )
      }),
    )
  }

  function fold(item) {
    const progress = el('b.text-figure-2', null, `${item.progress}%`)
    const people = el('span.text-caption', null, teamText(item))
    const place = el('div')
    const draw = () => {
      // o foco continua no botão que a pessoa está apertando
      const pressed = place.contains(document.activeElement)
        ? document.activeElement.getAttribute('aria-label')
        : null
      place.replaceChildren(team(item, redrawTeams))
      people.textContent = teamText(item)
      if (!pressed) return
      const again = [...place.querySelectorAll('button')].find(
        (button) => button.getAttribute('aria-label') === pressed,
      )
      const target = again?.disabled ? again.parentElement.querySelector(':enabled') : again
      target?.focus({ preventScroll: true })
    }
    teams.push(draw)
    draw()
    const node = el(
      'details.day-fold',
      { name: 'etapa', open: item.id === opened },
      el(
        'summary',
        null,
        el('span', null, el('span.text-title-3', null, item.name), el('br'), people),
        progress,
        icon('abrir'),
      ),
      el(
        'div.day-fold-body',
        null,
        tape(item),
        el('h3.text-title-3', null, 'Quem trabalhou aqui'),
        place,
      ),
    )
    node.addEventListener('pull:change', ({ detail }) => {
      progress.textContent = `${detail}%`
    })
    node.addEventListener('toggle', () => {
      if (node.open) opened = item.id
    })
    return node
  }

  let teams = []
  // a diária de uma etapa muda o que cabe nas outras (RN-20), então todas se atualizam
  const redrawTeams = () => teams.forEach((draw) => draw())

  Hoje.render = () => {
    const { stages } = Hoje.day
    if (!stages.some(({ id }) => id === opened)) {
      opened = (stages.find(({ progress }) => progress < 100) ?? stages[0]).id
    }
    teams = []
    holder.replaceChildren(...stages.map(fold))
    document.dispatchEvent(new Event('ruler:draw'))
  }
})()

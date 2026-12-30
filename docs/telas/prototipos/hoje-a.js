// Composição A de "Hoje": a equipe primeiro. Uma etapa vale para todos, e quem se dividiu entre
// duas abre a conta dele.
;(() => {
  const { el } = Apoio
  const { NAMES, SAID, crowded, log, stepper, tape, total, written } = Hoje
  const crew = document.getElementById('equipe')
  const pick = document.getElementById('etapa')
  const dialog = document.getElementById('dividir')
  const list = document.getElementById('dividir-lista')

  const stageName = (id) => Hoje.day.stages.find((item) => item.id === id).name

  function choice(who, index) {
    const value = total(who)
    return el(
      'fieldset.choice.has-4',
      null,
      el('legend.sr-only', null, `Diária de ${who.name}`),
      Object.keys(NAMES)
        .map(Number)
        .sort((a, b) => a - b)
        .map((option) => {
          const input = el('input', {
            type: 'radio',
            name: `diaria-${index}`,
            value: option,
            checked: option === value,
          })
          input.addEventListener('change', () => {
            // a escolha direta vale para a etapa de cima e apaga uma divisão anterior
            who.logs = {}
            log(who, pick.value, option)
            drawRow(who, index, input.value)
          })
          return el(
            'label',
            null,
            input,
            el('span', { 'aria-hidden': 'true' }, NAMES[option]),
            el('span.sr-only', null, SAID[option]),
          )
        }),
    )
  }

  function extra(who, index) {
    if (total(who) === 0) return null
    const places = Object.entries(who.logs)
    const text = places.map(([id, value]) => `${stageName(id)} ${written(value)}`).join(', ')
    const button = el(
      'button.link-button',
      { type: 'button', 'aria-label': `Dividir a diária de ${who.name} por etapa` },
      'Dividir',
    )
    button.addEventListener('click', () => split(who, index))
    return el('p.crew-split', null, el('span', null, text), button)
  }

  /** Redesenha só a linha tocada: o resto da lista não se mexe debaixo do dedo. */
  function drawRow(who, index, focus) {
    const old = crew.children[index]
    const row = el(
      'li.crew-row',
      null,
      el('div.crew-name', null, el('b', null, who.name), el('span.text-caption', null, who.trade)),
      choice(who, index),
      extra(who, index),
      crowded(who),
    )
    if (old) old.replaceWith(row)
    else crew.append(row)
    if (focus !== undefined) row.querySelector(`[value="${focus}"]`).focus({ preventScroll: true })
  }

  function split(who, index) {
    document.getElementById('dividir-titulo').textContent = `Dividir a diária de ${who.name}`
    const draw = () => {
      list.replaceChildren(
        ...Hoje.day.stages.map((item) =>
          el('li', null, el('span', null, item.name), stepper(who, item, draw)),
        ),
      )
      document.getElementById('dividir-limite').hidden = total(who) < Hoje.LIMIT
      drawRow(who, index)
    }
    draw()
    dialog.showModal()
  }

  document.getElementById('todos').addEventListener('click', () => {
    Hoje.day.crew.forEach((who, index) => {
      if (total(who) > 0) return
      log(who, pick.value, 1)
      drawRow(who, index)
    })
  })

  Hoje.render = () => {
    const { stages, crew: people } = Hoje.day
    pick.replaceChildren(...stages.map(({ id, name }) => el('option', { value: id }, name)))
    pick.value = (stages.find(({ progress }) => progress < 100) ?? stages[0]).id
    crew.replaceChildren()
    people.forEach((who, index) => drawRow(who, index))
    if (people.length === 0) {
      crew.append(
        el('li.crew-empty', null, 'Ninguém foi atribuído a esta obra. Adicione quem trabalhou hoje.'),
      )
    }
    document.getElementById('todos').hidden = people.length === 0
    document.getElementById('etapas').replaceChildren(
      ...stages.map((item) => el('li', null, el('h3.text-title-3', null, item.name), tape(item))),
    )
    document.dispatchEvent(new Event('ruler:draw'))
  }
})()

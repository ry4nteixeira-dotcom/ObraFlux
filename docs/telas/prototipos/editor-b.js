// Composição B do editor: o dinheiro primeiro. A moldura mostra o preço inteiro dividido em custo e
// lucro, e puxar a divisa muda a margem; na folha, uma etapa aberta por vez.
;(() => {
  const { el, icon } = Apoio
  const { addItem, addStage, onChange, openItem, out, refresh, setMargin } = Editor
  const holder = document.getElementById('etapas')
  const split = document.getElementById('divisa')
  const range = document.getElementById('divisa-margem')
  let opened = null

  function itemButton(line) {
    const button = el(
      'button.item-row',
      { type: 'button', data: { item: line.id }, disabled: Editor.locked },
      out('span', `${line.id}:name`),
      out('b', `${line.id}:price`),
      el('span.item-sum', null, out('span', `${line.id}:sum`)),
      el('span.item-problem', null, out('span', `${line.id}:problem`)),
    )
    button.addEventListener('click', () => openItem(line, button))
    return el('li', null, button)
  }

  function fold(group) {
    const add = el(
      'button.button.button-quiet.add-button.when-open',
      { type: 'button' },
      icon('somar'),
      'Adicionar item',
    )
    add.addEventListener('click', () => openItem(addItem(group), add))
    const node = el(
      'details.fold',
      { name: 'etapa', open: group.id === opened },
      el(
        'summary',
        null,
        icon('abrir'),
        el(
          'span',
          null,
          el('span.text-title-3', null, group.name || 'Etapa sem nome'),
          el('br'),
          el('span.text-caption', null, out('span', `${group.id}:count`)),
        ),
        el(
          'span.fold-value.is-cost',
          null,
          el('span.text-caption', null, 'Custo'),
          out('span', `${group.id}:cost`),
        ),
        el(
          'span.fold-value',
          null,
          el('span.text-caption', null, 'Preço'),
          out('b', `${group.id}:price`),
        ),
      ),
      el('div.fold-body', null, el('ul.item-list', null, group.items.map(itemButton)), add),
    )
    node.addEventListener('toggle', () => {
      if (node.open) opened = group.id
    })
    return node
  }

  Editor.redraw = (focus) => {
    const { stages } = Editor.budget
    const owner = focus && stages.find(({ items }) => items.includes(focus))
    if (owner) opened = owner.id
    if (!stages.some(({ id }) => id === opened)) opened = stages[0]?.id
    const add = el('button.button.button-secondary.add-stage.when-open', { type: 'button' }, 'Adicionar etapa')
    add.addEventListener('click', newStage)
    holder.replaceChildren(
      ...(stages.length === 0 ? [] : [el('div.folds', null, stages.map(fold)), add]),
    )
    document.getElementById('primeira').closest('.empty').hidden = stages.length > 0
    refresh({ quiet: true })
  }

  function newStage() {
    openItem(addStage().items[0])
  }
  document.getElementById('primeira').addEventListener('click', newStage)

  // ---- a divisa entre custo e lucro ----

  let last = null
  onChange((result) => {
    last = result
    const share = result.total > 0n ? Number((result.cost * 10_000n) / result.total) / 100 : 100
    split.style.setProperty('--split-at', `${Math.min(Math.max(share, 0), 100)}%`)
    range.value = Number(Editor.budget.margin) / 100
    range.setAttribute('aria-valuetext', result.values.effective)
    range.disabled = Editor.locked
  })

  /** Do lugar do dedo para a margem que põe a divisa ali, já descontando o desconto. */
  function marginAt(clientX) {
    const { left, width } = split.getBoundingClientRect()
    const share = Math.min(Math.max((clientX - left) / width, 0.09), 1)
    const total = Number(last.cost) / share
    const price = total + Number(Editor.budget.discount)
    return BigInt(Math.round((1 - Number(last.cost) / price) * 1000)) * 10n
  }

  let before = null
  split.addEventListener('pointerdown', (event) => {
    if (Editor.locked || event.button !== 0 || !last || last.cost === 0n) return
    before = Editor.budget.margin
    split.setPointerCapture(event.pointerId)
  })
  split.addEventListener('pointermove', (event) => {
    if (before === null) return
    split.classList.add('is-dragging')
    setMargin(marginAt(event.clientX), { quiet: true })
  })
  split.addEventListener('pointerup', (event) => {
    if (before === null) return
    split.classList.remove('is-dragging')
    setMargin(marginAt(event.clientX))
    before = null
  })
  // o navegador ficou com o gesto, em geral para rolar a página: a margem volta a ser a de antes
  split.addEventListener('pointercancel', () => {
    if (before === null) return
    split.classList.remove('is-dragging')
    setMargin(before)
    before = null
  })
  range.addEventListener('input', () => setMargin(BigInt(Math.round(Number(range.value) * 100))))
})()

// Composição A do editor: uma planilha com o preço sempre à vista. No computador tudo se edita na
// linha, só com o teclado se a pessoa quiser; no celular cada linha abre o painel do item.
;(() => {
  const { el, icon } = Apoio
  const { CATEGORIES, addItem, addStage, changed, check, openItem, out, refresh, removeItem } = Editor
  const holder = document.getElementById('etapas')
  const wide = matchMedia('(min-width: 62rem)')

  function cell(line, name, label, props) {
    const tag = name === 'description' ? 'textarea' : 'input'
    const classes = name === 'quantity' || name === 'cost' ? '.cell.right' : '.cell'
    const field = el(tag + classes, {
      name,
      'aria-label': `${label} de ${line.description || 'item novo'}`,
      autocomplete: 'off',
      disabled: Editor.locked,
      ...props,
    })
    field.value = line[name]
    field.addEventListener('input', () => {
      line[name] = field.value
      check(field)
      changed()
    })
    return field
  }

  /** Enter desce para a mesma coluna da linha de baixo; na última, cria um item. */
  function onKey(event, group, line) {
    if (event.key !== 'Enter' || event.shiftKey || event.target.tagName === 'SELECT') return
    event.preventDefault()
    const below = group.items[group.items.indexOf(line) + 1]
    if (!below) {
      addItem(group, line)
      return
    }
    holder.querySelector(`[data-item="${below.id}"] [name="${event.target.name}"]`)?.focus()
  }

  function row(group, line) {
    const kind = el(
      'select.cell',
      { name: 'category', 'aria-label': `Tipo de ${line.description || 'item novo'}`, disabled: Editor.locked },
      Object.entries(CATEGORIES).map(([value, name]) => el('option', { value }, name)),
    )
    kind.value = line.category
    kind.addEventListener('change', () => {
      line.category = kind.value
      changed()
    })
    const remove = el(
      'button.icon-button.when-open',
      { type: 'button', 'aria-label': `Excluir ${line.description || 'item novo'}` },
      icon('lixeira'),
    )
    remove.addEventListener('click', () => removeItem(line))
    const quantity = cell(line, 'quantity', 'Quantidade', { inputmode: 'decimal' })
    const cost = cell(line, 'cost', 'Custo unitário', { inputmode: 'decimal' })
    const node = el(
      'tr',
      { data: { item: line.id } },
      el(
        'th',
        { scope: 'row' },
        cell(line, 'description', 'Descrição', { rows: 1, maxlength: 300, placeholder: 'O que será feito ou comprado' }),
      ),
      el('td', null, kind),
      el('td', null, quantity),
      el('td', null, cell(line, 'unit', 'Unidade', { maxlength: 10 })),
      el('td', null, cost),
      el('td.right', null, el('span.cell-out', null, out('span', `${line.id}:cost`))),
      el('td.right', null, el('span.cell-out', null, out('b', `${line.id}:price`))),
      el('td', null, remove),
    )
    node.addEventListener('keydown', (event) => onKey(event, group, line))
    check(quantity)
    check(cost)
    return node
  }

  function table() {
    const column = (name, kind) => el(kind ? `th.${kind}` : 'th', { scope: 'col' }, name)
    const head = el(
      'tr',
      null,
      column('Descrição'),
      column('Tipo', 'col-kind'),
      column('Quantidade', 'col-quantity.right'),
      column('Unidade', 'col-unit'),
      column('Custo unitário', 'col-cost.right'),
      column('Custo', 'col-total.right'),
      column('Preço', 'col-total.right'),
      el('td.col-remove'),
    )
    const bodies = Editor.budget.stages.map((group, index) => {
      const name = el('input.cell.is-stage', {
        'aria-label': `Nome da etapa ${index + 1}`,
        placeholder: 'Nome da etapa',
        maxlength: 160,
        autocomplete: 'off',
        disabled: Editor.locked,
      })
      name.value = group.name
      name.addEventListener('input', () => {
        group.name = name.value
        changed()
      })
      const add = el(
        'button.button.button-quiet.add-button.when-open',
        { type: 'button' },
        icon('somar'),
        'Adicionar item',
      )
      add.addEventListener('click', () => addItem(group))
      return el(
        'tbody',
        { data: { stage: group.id } },
        el(
          'tr.stage-row',
          null,
          el('th', { scope: 'rowgroup', colspan: 5 }, name),
          el('td.right', null, out('span', `${group.id}:cost`)),
          el('td.right', null, out('b', `${group.id}:price`)),
          el('td'),
        ),
        group.items.map((line) => row(group, line)),
        el('tr', null, el('td', { colspan: 8 }, add)),
      )
    })
    return el('table.budget', null, el('thead', null, head), bodies)
  }

  function list() {
    return el(
      'div.stage-list',
      null,
      Editor.budget.stages.map((group) => {
        const add = el(
          'button.button.button-quiet.add-button.when-open',
          { type: 'button' },
          icon('somar'),
          'Adicionar item',
        )
        add.addEventListener('click', () => openItem(addItem(group), add))
        return el(
          'section',
          null,
          el(
            'div.stage-title',
            null,
            el('h2.text-title-2', null, group.name || 'Etapa sem nome'),
            out('span', `${group.id}:price`),
          ),
          el(
            'ul.item-list',
            null,
            group.items.map((line) => {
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
            }),
          ),
          add,
        )
      }),
    )
  }

  function newStage() {
    const group = addStage()
    if (wide.matches) holder.querySelector(`[data-stage="${group.id}"] .is-stage`).focus()
    else openItem(group.items[0])
  }

  Editor.redraw = (focus) => {
    const add = el('button.button.button-secondary.add-stage.when-open', { type: 'button' }, 'Adicionar etapa')
    add.addEventListener('click', newStage)
    const { stages } = Editor.budget
    holder.replaceChildren(...(stages.length === 0 ? [] : [wide.matches ? table() : list(), add]))
    document.getElementById('primeira').closest('.empty').hidden = stages.length > 0
    refresh({ quiet: true })
    if (focus && wide.matches) {
      holder.querySelector(`[data-item="${focus.id}"] [name="description"]`)?.focus()
    }
  }

  wide.addEventListener('change', () => Editor.redraw())
  // no celular o total acompanha a lista e sai de cena quando o preço completo aparece
  const bar = document.getElementById('barra')
  new IntersectionObserver(([entry]) => bar.classList.toggle('is-away', entry.isIntersecting)).observe(
    document.getElementById('preco'),
  )
  document.getElementById('primeira').addEventListener('click', newStage)
})()

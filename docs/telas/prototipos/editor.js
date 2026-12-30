// Editor de orçamento (T077): RF-06, RF-08, RF-23, RN-01 a RN-07 e RN-28. Este arquivo guarda o
// orçamento, faz as contas e cuida do painel de um item, que as duas composições usam. As contas
// são em centavos inteiros (BigInt), com metade para longe do zero, como o servidor vai fazer; na
// interface de verdade a tela só mostra a prévia, e quem decide é ele.
const Editor = (() => {
  const { el, icon, fresh } = Apoio
  const CATEGORIES = {
    material: 'Material',
    labor: 'Mão de obra',
    equipment: 'Equipamento',
    subcontract: 'Terceirizado',
    other: 'Outro',
  }
  const LIMIT = 99_999_999_999n // R$ 999.999.999,99
  const MAX_MARGIN = 9090n // 90,90% (RN-28)
  let ids = 0
  const id = () => `i${++ids}`

  // ---- números em português ----

  const grouped = new Intl.NumberFormat('pt-BR')
  /** Centavos (ou centésimos) para "1.234,56". */
  const show = (value) => {
    const size = value < 0n ? -value : value
    return `${value < 0n ? '−' : ''}${grouped.format(size / 100n)},${String(size % 100n).padStart(2, '0')}`
  }
  const reais = (value) => `${value < 0n ? '− ' : ''}R$\u00a0${show(value < 0n ? -value : value)}`
  const percent = (value) => `${show(value)}%`

  /** "1.250,90" para inteiro com `places` casas; nulo quando não é um número válido. */
  function parse(text, places) {
    const clean = text.trim().replaceAll('.', '')
    const match = /^(\d{1,12})(?:,(\d*))?$/.exec(clean)
    if (!match || (match[2] ?? '').length > places) return null
    return BigInt(match[1] + (match[2] ?? '').padEnd(places, '0'))
  }

  /** Divisão com arredondamento de metade para longe do zero (RN-01). */
  function divide(value, by) {
    const sign = value < 0n !== by < 0n ? -1n : 1n
    const [top, bottom] = [value < 0n ? -value : value, by < 0n ? -by : by]
    return sign * ((top * 2n + bottom) / (bottom * 2n))
  }

  const toMarkup = (margin) => divide(margin * 10_000n, 10_000n - margin)
  const toMargin = (markup) => divide(markup * 10_000n, 10_000n + markup)

  // ---- o orçamento ----

  const item = (description, category, quantity, unit, cost) => ({
    id: id(),
    description,
    category,
    quantity,
    unit,
    cost,
  })
  const stage = (name, items) => ({ id: id(), name, items })

  const reference = () => ({
    stages: [
      stage('Alvenaria', [
        item('Blocos de concreto, cimento e argamassa', 'material', '100', 'un', '12,00'),
        item('Mão de obra de pedreiro', 'labor', '10', 'diárias', '200,00'),
      ]),
      stage('Revestimento', [
        item('Porcelanato 60 × 60 e rejunte', 'material', '50', 'm²', '40,00'),
        item('Mão de obra de azulejista', 'labor', '4', 'diárias', '250,00'),
      ]),
    ],
    margin: 2500n,
    markup: 3333n,
    discount: 6646n,
  })

  const huge = () => ({
    ...reference(),
    discount: 0n,
    stages: Array.from({ length: 50 }, (_, index) =>
      stage(
        index === 0
          ? 'Instalações hidráulicas, elétricas e de gás de todas as unidades dos blocos A e B'
          : `Etapa ${index + 1}`,
        Array.from({ length: 10 }, (_, line) =>
          line === 0 && index === 0
            ? item(
                'Fornecimento e instalação de revestimento cerâmico retificado em todas as paredes ' +
                  'das áreas molhadas, com regularização da base e duas demãos de impermeabilizante',
                'subcontract',
                '125.000,5',
                'm²',
                '1.250,90',
              )
            : item(`Serviço ${line + 1} da etapa ${index + 1}`, 'material', '12', 'un', '35,00'),
        ),
      ),
    ),
  })

  let budget = reference()
  let locked = false

  function compute() {
    const values = {}
    let cost = 0n
    let sum = 0n
    let complete = true
    for (const { id: stageId, items } of budget.stages) {
      let stageCost = 0n
      let stagePrice = 0n
      for (const line of items) {
        const quantity = parse(line.quantity, 4)
        const unit = parse(line.cost, 2)
        if (!quantity || unit === null || !line.description.trim()) complete = false
        // um motivo por item, para a linha do celular; na planilha cada célula diz o seu
        values[`${line.id}:problem`] = !quantity
          ? 'Falta a quantidade'
          : unit === null
            ? 'Confira o custo unitário'
            : line.description.trim()
              ? ''
              : 'Falta a descrição'
        const lineCost = divide((quantity ?? 0n) * (unit ?? 0n), 10_000n)
        const linePrice = divide(lineCost * (10_000n + budget.markup), 10_000n)
        stageCost += lineCost
        stagePrice += linePrice
        values[`${line.id}:cost`] = show(lineCost)
        values[`${line.id}:price`] = show(linePrice)
        values[`${line.id}:sum`] = `${line.quantity || '0'} ${line.unit} × R$\u00a0${line.cost || '0,00'}`
        values[`${line.id}:name`] = line.description.trim() || 'Item sem descrição'
      }
      cost += stageCost
      sum += stagePrice
      values[`${stageId}:cost`] = show(stageCost)
      values[`${stageId}:price`] = show(stagePrice)
      values[`${stageId}:count`] = `${items.length} ${items.length === 1 ? 'item' : 'itens'}`
    }
    const total = sum - budget.discount
    const profit = total - cost
    const margin = total > 0n ? divide(profit * 10_000n, total) : 0n
    Object.assign(values, {
      cost: reais(cost),
      sum: reais(sum),
      total: reais(total),
      profit: reais(profit),
      effective: percent(margin),
    })
    return { values, cost, sum, total, profit, margin, complete, over: total > LIMIT || cost > LIMIT }
  }

  // ---- tela: tudo que é calculado tem data-out com o nome do valor ----

  const listeners = []

  /** Reescreve os valores calculados e acende só os que mudaram. */
  function refresh({ quiet = false } = {}) {
    const result = compute()
    for (const node of document.querySelectorAll('[data-out]')) {
      const text = result.values[node.dataset.out]
      if (text === undefined || node.textContent === text) continue
      node.textContent = text
      if (!quiet) fresh(node)
    }
    // acima de cem milhões a conta não cabe no rodapé com a letra grande
    const money = document.querySelector('.price, .money')
    money?.classList.toggle('is-long', result.values.total.length > 15)
    for (const listen of listeners) listen(result, quiet)
  }

  const out = (tag, name) => el(tag, { data: { out: name } })

  function changed(options) {
    const saved = document.getElementById('salvo')
    if (saved) saved.textContent = 'Alterações não salvas'
    refresh(options)
  }

  // margem, markup e desconto: mudar um lado reescreve o outro (RF-23)
  const rates = [...document.querySelectorAll('[data-rate]')]

  function writeRates(except) {
    for (const field of rates) {
      if (field !== except) field.value = show(budget[field.dataset.rate])
    }
  }

  function setMargin(margin) {
    budget.margin = margin < 0n ? 0n : margin > MAX_MARGIN ? MAX_MARGIN : margin
    budget.markup = toMarkup(budget.margin)
  }

  function complain(field, message) {
    field.setAttribute('aria-invalid', String(Boolean(message)))
    const note = document.getElementById(`${field.id}-erro`)
    note.hidden = !message
    note.querySelector('span').textContent = message
  }

  for (const field of rates) {
    const kind = field.dataset.rate
    field.addEventListener('input', () => {
      const value = parse(field.value || '0', 2)
      if (value === null) return complain(field, 'Use só números, como 25,00.')
      if (kind === 'margin' && value > MAX_MARGIN) return complain(field, 'A margem vai até 90,90%.')
      if (kind === 'markup' && value > 99_999n) return complain(field, 'O markup vai até 999,99%.')
      if (kind === 'discount' && value > compute().sum) {
        return complain(field, 'O desconto não pode passar da soma dos preços.')
      }
      complain(field, '')
      if (kind === 'margin') setMargin(value)
      else if (kind === 'markup') Object.assign(budget, { markup: value, margin: toMargin(value) })
      else budget.discount = value
      writeRates(field)
      changed()
    })
    field.addEventListener('blur', () => {
      complain(field, '')
      writeRates()
    })
    field.addEventListener('focus', () => field.select())
  }

  // o que o servidor também vai recusar (RNF-11), dito junto do campo
  const PROBLEMS = {
    quantity: (text) => (parse(text, 4) ? '' : 'Mais que zero, até 4 casas'),
    cost: (text) => (parse(text, 2) === null ? 'Até 2 casas, como 12,50' : ''),
  }

  /** Marca o campo e escreve o erro depois dele, sem mexer no que foi digitado. */
  function check(field, place = field) {
    const text = PROBLEMS[field.name]?.(field.value) ?? ''
    field.setAttribute('aria-invalid', String(Boolean(text)))
    if (place.nextElementSibling?.matches('.cell-error')) place.nextElementSibling.remove()
    if (text) place.after(el('span.cell-error', { role: 'alert' }, text))
  }

  // ---- painel de um item ----

  const drawer = document.getElementById('item')
  const drawerForm = document.getElementById('item-form')
  let open = null
  let opener = null

  const allItems = () =>
    budget.stages.flatMap((group) => group.items.map((line) => ({ group, line })))

  function fillDrawer() {
    const list = allItems()
    const index = list.findIndex(({ line }) => line === open)
    const { group } = list[index]
    document.getElementById('item-titulo').textContent = open.description.trim() || 'Item novo'
    document.getElementById('item-etapa').textContent =
      `${group.name}, item ${group.items.indexOf(open) + 1} de ${group.items.length}`
    for (const field of drawerForm.querySelectorAll('[name]')) {
      field.value = open[field.name]
      check(field, field.closest('.affix') ?? field)
    }
    for (const [node, kind] of [
      ['item-custo', 'cost'],
      ['item-preco', 'price'],
    ]) {
      document.getElementById(node).dataset.out = `${open.id}:${kind}`
    }
    drawerForm.querySelector('[data-move="-1"]').disabled = index === 0
    drawerForm.querySelector('[data-move="1"]').disabled = index === list.length - 1
    for (const row of document.querySelectorAll('[data-item]')) {
      row.toggleAttribute('data-open', row.dataset.item === open.id)
    }
    refresh({ quiet: true })
  }

  function openItem(line, from) {
    open = line
    opener = from ?? opener
    fillDrawer()
    if (drawer.open) return
    // no computador o painel fica ao lado da lista, que continua clicável; no celular ocupa a tela
    if (matchMedia('(min-width: 62rem)').matches) drawer.show()
    else drawer.showModal()
  }

  if (drawer) {
    drawerForm.addEventListener('input', (event) => {
      open[event.target.name] = event.target.value
      check(event.target, event.target.closest('.affix') ?? event.target)
      if (event.target.name === 'description') {
        document.getElementById('item-titulo').textContent = event.target.value.trim() || 'Item novo'
      }
      changed()
    })
    drawerForm.addEventListener('click', (event) => {
      const button = event.target.closest('button')
      if (!button) return
      if (button.dataset.move) {
        const list = allItems()
        const index = list.findIndex(({ line }) => line === open)
        openItem(list[index + Number(button.dataset.move)].line)
      }
      if (button.dataset.remove !== undefined) {
        const target = open
        drawer.close()
        removeItem(target)
      }
    })
    drawer.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') drawer.close()
    })
    drawer.addEventListener('close', () => {
      for (const row of document.querySelectorAll('[data-open]')) row.removeAttribute('data-open')
      document.querySelector(`[data-item="${open?.id}"]`)?.focus()
      open = null
    })
  }

  // ---- acrescentar e excluir ----

  let redraw = () => {}

  function addItem(group, after) {
    const line = item('', 'material', '1', 'un', '0,00')
    const place = after ? group.items.indexOf(after) + 1 : group.items.length
    group.items.splice(place, 0, line)
    redraw(line)
    changed()
    return line
  }

  function addStage() {
    const group = stage('', [])
    budget.stages.push(group)
    addItem(group)
    return group
  }

  const toast = document.getElementById('aviso')
  let hide = 0

  /** Excluir no rascunho não pergunta: avisa e deixa desfazer. */
  function removeItem(line) {
    const group = budget.stages.find(({ items }) => items.includes(line))
    const place = group.items.indexOf(line)
    group.items.splice(place, 1)
    redraw()
    changed()
    const undo = el('button.link-button', { type: 'button' }, 'Desfazer')
    undo.addEventListener('click', () => {
      group.items.splice(place, 0, line)
      toast.hidePopover()
      redraw(line)
      changed()
    })
    toast.replaceChildren(
      icon('lixeira'),
      el('span', null, `${line.description.trim() || 'Item'} saiu do orçamento.`),
      undo,
    )
    toast.showPopover()
    clearTimeout(hide)
    hide = setTimeout(() => toast.hidePopover(), 8000)
  }

  // ---- salvar, enviar e situações ----

  const get = (name) => document.getElementById(name)

  get('salvar')?.addEventListener('click', ({ currentTarget: button }) => {
    button.disabled = true
    button.textContent = 'Salvando…'
    setTimeout(() => {
      button.disabled = false
      button.textContent = 'Salvar'
      const state = document.querySelector('[data-state="situacao"]').value
      get('falha').hidden = state !== 'falha'
      if (state === 'conflito') get('conflito').showModal()
      else if (state !== 'falha') get('salvo').textContent = 'Salvo agora'
    }, 600)
  })

  get('enviar')?.addEventListener('click', () => {
    const { total, complete, over } = compute()
    const empty = budget.stages.every(({ items }) => items.length === 0)
    const missing = [
      empty && 'Coloque ao menos um item.',
      !empty && !complete && 'Há item sem descrição ou sem quantidade.',
      !empty && total <= 0n && 'O total precisa ser maior que zero.',
      over && 'O total passa de R$ 999.999.999,99.',
    ].filter(Boolean)
    get('pendencias').replaceChildren(...missing.map((text) => el('li', null, text)))
    get('pendente').hidden = missing.length === 0
    if (missing.length > 0) get('pendente').scrollIntoView({ block: 'nearest' })
    else get('envio').showModal()
  })

  document.addEventListener('proto:state', ({ detail: { situacao } }) => {
    budget = situacao === 'grande' ? huge() : reference()
    if (situacao === 'novo') budget = { ...reference(), stages: [], discount: 0n }
    if (situacao === 'invalido') {
      budget.stages[0].items[1].quantity = '0'
      budget.stages[1].items[0].cost = '40,009'
    }
    locked = situacao === 'enviado'
    if (drawer?.open) drawer.close()
    if (get('falha')) get('falha').hidden = situacao !== 'falha'
    if (get('pendente')) get('pendente').hidden = true
    get('salvo').textContent = locked ? 'Enviado em 23/11/2026' : 'Salvo às 14:32'
    for (const field of rates) field.disabled = locked
    document.body.classList.toggle('is-locked', locked)
    writeRates()
    redraw()
    refresh({ quiet: true })
  })

  return {
    CATEGORIES,
    addItem,
    addStage,
    changed,
    check,
    get budget() {
      return budget
    },
    get locked() {
      return locked
    },
    onChange: (listen) => listeners.push(listen),
    openItem,
    out,
    parse,
    refresh,
    removeItem,
    /** `quiet`: enquanto o dedo puxa, os números acompanham sem acender a cada passo. */
    setMargin(margin, options) {
      setMargin(margin)
      writeRates()
      changed(options)
    },
    get redraw() {
      return redraw
    },
    set redraw(run) {
      redraw = run
    },
  }
})()

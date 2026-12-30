// Proposta pública (T074): RF-08, RF-09, RF-10, RN-02, RN-06, RN-08, RN-09, RN-11 e RN-45. Dados
// fictícios, os do cenário de referência. A página só recebe descrição, quantidade, unidade e
// preço: custo, markup e margem não existem aqui nem escondidos.
;(() => {
  const { el, reais, date } = Apoio
  const amount = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2 })

  const COMPANY = {
    name: 'Reformas Horizonte',
    phone: '(11) 0000-0000',
    email: 'contato@exemplo.com.br',
  }
  const DECISION = { name: 'Marina Costa', when: '27/11/2026, às 14:32' }

  // item: [descrição, quantidade, unidade, preço da linha em centavos]
  const REFERENCE = {
    number: 14,
    revision: 2,
    title: 'Reforma do apartamento 302',
    client: 'Marina Costa',
    sent: '2026-11-23',
    valid: '2026-12-08',
    discount: 6646,
    stages: [
      {
        name: 'Alvenaria',
        items: [
          ['Blocos de concreto, cimento e argamassa', '100', 'un', 159996],
          ['Mão de obra de pedreiro', '10', 'diárias', 266660],
        ],
      },
      {
        name: 'Revestimento',
        items: [
          ['Porcelanato 60 × 60 e rejunte', '50', 'm²', 266660],
          ['Mão de obra de azulejista', '4', 'diárias', 133330],
        ],
      },
    ],
    terms:
      'Pagamento em três parcelas mensais, a primeira no aceite.\n' +
      'Entulho retirado em caçamba, por conta da empresa.\n' +
      'Início em até dez dias depois do aceite.',
  }

  const DEDUCTION = {
    ...REFERENCE,
    number: 17,
    revision: 1,
    title: 'Retirada do piso da área de serviço',
    sent: '2027-01-11',
    valid: '2027-01-25',
    discount: 0,
    deduction: true,
    stages: [
      { name: 'Revestimento', items: [['Porcelanato 60 × 60 e rejunte', '20', 'm²', 106664]] },
    ],
    terms: 'Só o material sai da obra. A mão de obra e o prazo continuam os mesmos.',
  }

  const LONG_NAME =
    'Reforma completa da cobertura, fachada, áreas comuns e instalações do Condomínio Residencial ' +
    'Jardim das Palmeiras Imperiais, blocos A, B, C e D, etapa dois'
  const LONG_ITEM =
    'Fornecimento e instalação de revestimento cerâmico retificado em todas as paredes das áreas ' +
    'molhadas, incluindo regularização da base, impermeabilização com duas demãos, rejunte ' +
    'epóxi na cor escolhida pelo cliente, recortes, acabamento de cantos e limpeza final do local'

  const HUGE = {
    ...REFERENCE,
    title: LONG_NAME,
    client: 'Condomínio Residencial Jardim das Palmeiras Imperiais, administração dos blocos A a D',
    discount: 0,
    stages: Array.from({ length: 12 }, (_, stage) => ({
      name: stage === 0 ? 'Instalações hidráulicas, elétricas e de gás' : `Etapa ${stage + 1}`,
      items: Array.from({ length: 6 }, (_, item) => [
        item === 0 ? LONG_ITEM : `Serviço ${item + 1} da etapa ${stage + 1}`,
        item === 0 ? '1.000.000' : String((item + 1) * 12),
        item === 0 ? 'm²' : 'un',
        // o primeiro item leva o total ao maior valor que o sistema aceita: R$ 999.999.999,99
        item === 0 && stage === 0 ? 99_990_944_999 : 125000 + item * 1000,
      ]),
    })),
    terms: `${REFERENCE.terms}\n${LONG_ITEM}. ${LONG_ITEM}.`,
  }

  const priceOf = (items) => items.reduce((total, item) => total + item[3], 0)

  /** Encolhe só o valor que não caberia na linha: a letra depende de quantos sinais ele tem. */
  function bigAmount(text) {
    const node = el('span.big-amount.num', null, text)
    node.style.setProperty('--chars', text.length)
    return node
  }

  function contact(lead) {
    return [
      `${lead} `,
      el('a.nowrap', { href: 'tel:+551100000000' }, COMPANY.phone),
      ' ou ',
      el('a', { href: `mailto:${COMPANY.email}` }, COMPANY.email),
      '.',
    ]
  }

  function itemsTable(stage) {
    return el(
      'table.lines',
      null,
      el(
        'thead',
        null,
        el(
          'tr',
          null,
          el('th', { scope: 'col' }, el('span', null, 'Descrição')),
          el('th.right', { scope: 'col' }, el('span', null, 'Quantidade')),
          el('th.right', { scope: 'col' }, el('span', null, 'Preço (R$)')),
        ),
      ),
      el(
        'tbody',
        null,
        stage.items.map(([what, quantity, unit, price]) =>
          el(
            'tr',
            null,
            el('th', { scope: 'row' }, what),
            el('td.right.num', null, `${quantity} ${unit}`),
            el('td.right.num', null, amount.format(price / 100)),
          ),
        ),
      ),
    )
  }

  /** Soma, desconto e total, na ordem da conta. Sem desconto, só o total. */
  function totals(proposal) {
    const sum = proposal.stages.reduce((total, stage) => total + priceOf(stage.items), 0)
    const total = sum - proposal.discount
    const name = proposal.deduction ? 'Valor a abater do contrato' : 'Total'
    return {
      total,
      text: `${proposal.deduction ? '− ' : ''}${reais(total)}`,
      rows: [
        ...(proposal.discount > 0
          ? [
              el('div', null, el('dt', null, 'Soma'), el('dd', null, reais(sum))),
              el('div', null, el('dt', null, 'Desconto'), el('dd', null, `− ${reais(proposal.discount)}`)),
            ]
          : []),
        el(
          'div.is-total',
          null,
          el('dt', null, name),
          el('dd', null, bigAmount(`${proposal.deduction ? '− ' : ''}${reais(total)}`)),
        ),
      ],
    }
  }

  const proposalFor = (situation) => {
    if (situation === 'supressao') return DEDUCTION
    return situation === 'grande' ? HUGE : REFERENCE
  }

  /** Por que não dá para decidir por este link, e o que fazer (RN-06, RF-08, RN-11). */
  function closedReason(situation, proposal) {
    if (situation === 'vencida') {
      return {
        title: `Esta proposta venceu em ${date(proposal.valid)}`,
        body: contact('Peça uma versão nova:'),
      }
    }
    if (situation === 'substituida') {
      return {
        title: 'Existe uma versão mais nova desta proposta',
        body: contact(`Peça o link novo à ${COMPANY.name}:`),
      }
    }
    if (situation === 'encerrada') {
      return {
        title: 'A obra deste aditivo já foi encerrada',
        body: contact('Ele não pode mais ser aceito. Fale com a empresa:'),
      }
    }
    return null
  }

  window.Proposta = { COMPANY, DECISION, closedReason, itemsTable, priceOf, proposalFor, totals }

  // ---- decisão: o mesmo comportamento nas duas composições ----

  const agreement = document.getElementById('acordo')
  const form = document.getElementById('aceite')
  const name = document.getElementById('nome')
  const error = document.getElementById('nome-erro')
  const failure = document.getElementById('falha')
  const refuse = document.getElementById('recusa')
  const refuseName = document.getElementById('recusa-nome')
  let situation = 'aberta'

  function setError(message) {
    name.setAttribute('aria-invalid', String(Boolean(message)))
    error.hidden = !message
    error.querySelector('span').textContent = message
  }

  /** Depois do momento, o espaço que o formulário ocupava se fecha devagar, sem salto. */
  function closeGap() {
    const from = agreement.offsetHeight
    agreement.style.minHeight = ''
    const to = agreement.offsetHeight
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const token = (name) => getComputedStyle(agreement).getPropertyValue(name).trim()
    agreement.animate([{ minHeight: `${from}px` }, { minHeight: `${to}px` }], {
      duration: parseFloat(token('--dur-panel')),
      easing: token('--ease-in-out'),
    })
  }

  /** Mostra a decisão no lugar do formulário. `now`: a pessoa acabou de decidir, então anima. */
  function settle({ accepted, by, now }) {
    // guarda a altura para o fim da página não pular debaixo do dedo
    if (now) agreement.style.minHeight = `${agreement.offsetHeight}px`
    form.hidden = true
    document.getElementById('decisao').hidden = false
    document.getElementById('decisao').classList.toggle('is-signing', now && accepted)
    document.getElementById('decisao').classList.toggle('is-refused', !accepted)
    document.getElementById('assinado').textContent = by
    document.getElementById('decisao-quando').textContent =
      `${accepted ? 'Aceita' : 'Recusada'} em ${DECISION.when}`
    document.getElementById('decisao-nota').textContent = accepted
      ? 'A decisão está registrada. Guarde este link: a proposta continua aqui.'
      : `A ${COMPANY.name} foi avisada e pode preparar outra versão.`
    document.body.dataset.decided = accepted ? 'aceita' : 'recusada'
    if (!now) return
    const result = document.getElementById('decisao')
    result.focus({ preventScroll: true })
    const moves = result.getAnimations({ subtree: true }).map((move) => move.finished)
    void Promise.allSettled(moves).then(closeGap)
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const typed = name.value.trim()
    if (typed.length < 2) {
      setError('Escreva seu nome completo.')
      name.focus()
      return
    }
    setError('')
    failure.hidden = true
    const button = form.querySelector('[type=submit]')
    const label = button.textContent
    const other = document.getElementById('recusar')
    button.disabled = true
    other.hidden = true
    button.setAttribute('aria-busy', 'true')
    button.textContent = 'Registrando…'
    setTimeout(() => {
      button.disabled = false
      other.hidden = false
      button.removeAttribute('aria-busy')
      button.textContent = label
      if (situation === 'falha') failure.hidden = false
      else settle({ accepted: true, by: typed, now: true })
    }, 700)
  })

  document.getElementById('recusar').addEventListener('click', () => {
    refuseName.value = name.value
    refuse.showModal()
  })
  refuse.addEventListener('close', () => {
    if (refuse.returnValue !== 'recusar') return
    settle({ accepted: false, by: refuseName.value.trim(), now: true })
  })

  document.addEventListener('proto:state', ({ detail }) => {
    situation = detail.situacao
    const proposal = proposalFor(situation)
    const reason = closedReason(situation, proposal)
    const decided = situation === 'aceita' || situation === 'recusada'
    delete document.body.dataset.decided
    agreement.style.minHeight = ''
    document.getElementById('decisao').hidden = true
    document.getElementById('decisao').classList.remove('is-signing')
    failure.hidden = true
    setError('')
    agreement.hidden = Boolean(reason)
    form.hidden = decided
    document.getElementById('fechada').hidden = !reason
    if (reason) {
      document.getElementById('fechada-titulo').textContent = reason.title
      document.getElementById('fechada-texto').replaceChildren(...reason.body)
      document.body.dataset.decided = 'fechada'
    }
    const thing = proposal.deduction ? 'supressão' : 'proposta'
    form.querySelector('[type=submit]').textContent = `Aceitar ${thing}`
    document.getElementById('recusar').textContent = `Recusar ${thing}`
    if (decided) settle({ accepted: situation === 'aceita', by: DECISION.name, now: false })
  })

  document.getElementById('imprimir').addEventListener('click', () => window.print())
})()

// Painel da empresa (T068). Dados fictícios; as contas seguem as regras de verdade:
// RN-12 (progresso), RN-24 e RN-25 (margens), RN-26 (atenção), RN-38 (atraso), RN-42 (caixa) e
// RN-44 (ordem). As duas composições usam os mesmos números e só mudam a hierarquia.
;(() => {
  const { el, icon, reais, percent, date, daysUntil, days } = Apoio

  // etapa: [nome, custo previsto, comprometido, progresso]; dinheiro em centavos
  const WORKS = [
    {
      name: 'Reforma do apartamento 302',
      client: 'Marina Costa',
      due: '2027-02-26',
      measured: '2026-12-27',
      contract: 820000,
      stages: [
        ['Alvenaria', 320000, 190000, 40],
        ['Revestimento', 300000, 0, 0],
      ],
    },
    {
      name: 'Loja da Rua das Palmeiras',
      client: 'Café Mirante',
      due: '2026-12-22',
      measured: '2026-12-28',
      contract: 4800000,
      stages: [
        ['Demolição', 400000, 390000, 100],
        ['Instalação elétrica', 900000, 1140000, 80],
        ['Forro e pintura', 1100000, 1080000, 90],
        ['Marcenaria', 1200000, 1170000, 90],
      ],
    },
    {
      name: 'Telhado do galpão Três Irmãos',
      client: 'Três Irmãos Embalagens',
      due: '2026-12-19',
      measured: '2026-12-16',
      contract: 2650000,
      stages: [
        ['Retirada das telhas', 308000, 300000, 100],
        ['Estrutura metálica', 800000, 760000, 100],
        ['Telhas e calhas', 800000, 620000, 80],
      ],
    },
    {
      name: 'Cozinha da Rua Ipê',
      client: 'Renato Alves',
      due: '2027-01-29',
      measured: '2026-12-28',
      contract: 3200000,
      stages: [
        ['Demolição e hidráulica', 808000, 790000, 100],
        ['Revestimento', 1000000, 330000, 36],
        ['Marcenaria', 800000, 0, 0],
      ],
    },
    {
      name: 'Casa do Jardim Botânico',
      client: 'Lígia Fontes',
      due: '2027-07-30',
      measured: '2026-12-24',
      contract: 14200000,
      stages: [
        ['Fundação', 2440000, 890000, 50],
        ['Estrutura', 4000000, 0, 0],
        ['Acabamento', 3500000, 0, 0],
      ],
    },
    {
      name: 'Área gourmet do Residencial Ilha Verde, torre B',
      client: 'Condomínio Residencial Ilha Verde',
      due: '2027-03-12',
      contract: 1890000,
      stages: [
        ['Alvenaria', 585200, 0, 0],
        ['Acabamento', 700000, 0, 0],
      ],
    },
    {
      name: 'Muro da Escola Caminho',
      client: 'Escola Caminho',
      due: '2027-01-15',
      measured: '2026-12-22',
      contract: 0,
      stages: [['Muro', 750000, 410000, 60]],
    },
  ]

  // vencidas: [vencimento, o quê, obra ou nada, valor]
  const PAYABLE = [
    ['2026-12-26', 'Material elétrico', 'Loja da Rua das Palmeiras', 228000],
    ['2026-12-27', 'Aluguel do escritório', null, 190000],
    ['2026-12-28', 'Aluguel do andaime', 'Telhado do galpão Três Irmãos', 120000],
  ]
  const RECEIVABLE = [['2026-12-20', 'Parcela 3 de 4', 'Telhado do galpão Três Irmãos', 662500]]
  const CASH = { until: '2027-01-28', today: 2164000, incoming: 1873333, outgoing: 2991000 }
  const OPEN_LOGS = 215000

  const sum = (rows, index) => rows.reduce((total, row) => total + row[index], 0)
  const margin = (contract, cost) => ((contract - cost) / contract) * 100

  /** Os motivos de atenção de uma obra, já escritos como aparecem na tela. */
  function reasonsOf(work) {
    const late = -daysUntil(work.due)
    const reasons = []
    for (const [name, planned, committed, progress] of work.stages) {
      const ahead = planned > 0 ? (committed / planned) * 100 - progress : 0
      if (committed > planned) {
        const excess = reais(committed - planned)
        reasons.push({
          kind: 'custo',
          text: `${name}: custo ${excess} acima do previsto`,
          said: `a etapa ${name} passou ${excess} do previsto`,
        })
      } else if (Math.round(ahead * 1e4) / 1e4 > 10) {
        const gap = `${Math.round(ahead)} pontos`
        reasons.push({
          kind: 'custo',
          text: `${name}: custo ${gap} à frente do progresso`,
          said: `na etapa ${name}, o custo está ${gap} à frente do serviço`,
        })
      }
    }
    if (late > 0) {
      reasons.push({
        kind: 'prazo',
        text: `Entrega venceu há ${days(late)}`,
        said: `a entrega venceu há ${days(late)}`,
      })
    }
    return reasons
  }

  function assess(work) {
    const planned = sum(work.stages, 1)
    const committed = sum(work.stages, 2)
    const weighted = work.stages.reduce((total, [, cost, , progress]) => total + cost * progress, 0)
    return {
      ...work,
      planned,
      committed,
      progress: weighted / planned,
      margin: work.contract ? margin(work.contract, Math.max(planned, committed)) : undefined,
      plannedMargin: work.contract ? margin(work.contract, planned) : undefined,
      reasons: reasonsOf(work),
    }
  }

  const byMargin = (a, b) => (a.margin ?? Infinity) - (b.margin ?? Infinity)
  const needsMe = (work) => work.reasons.length > 0

  /** Uma empresa com 200 obras: as mesmas, com números variados e sempre iguais entre visitas. */
  function manyWorks() {
    return Array.from({ length: 200 }, (_, index) => {
      const base = WORKS[index % WORKS.length]
      const calm = index % 9 !== 0
      const factor = 1 + ((index * 37) % 50) / 100
      return {
        ...base,
        name: index < WORKS.length ? base.name : `${base.name}, unidade ${index}`,
        due: calm ? '2027-05-14' : base.due,
        contract: Math.round((base.contract * factor) / 100) * 100,
        stages: calm ? base.stages.map(([n, p, , g]) => [n, p, Math.round((p * g) / 100), g]) : base.stages,
      }
    })
  }

  function worksFor(situation) {
    if (situation === 'vazia') return []
    const all = (situation === 'muitas' ? manyWorks() : WORKS).map(assess).sort(byMargin)
    return situation === 'em-dia' ? all.filter((work) => !needsMe(work)) : all
  }

  const alert = (text) => el('li', null, icon('atencao'), el('span', null, text))

  const measured = ({ measured: at }) =>
    at ? `Progresso informado em ${date(at)}` : 'Obra ainda não começou'

  function ruler(work, layout) {
    const { progress, planned, committed } = work
    return el('div.ruler', {
      data: {
        layout,
        level: 'work',
        progress: progress.toFixed(4),
        planned: (planned / 100).toFixed(2),
        committed: (committed / 100).toFixed(2),
      },
    })
  }

  function marginOf(work) {
    if (work.margin === undefined) return [el('dd.work-no-margin', null, 'Sem valor contratado')]
    const slipped = percent(work.margin) !== percent(work.plannedMargin)
    return [
      el('dd.text-figure-2', null, percent(work.margin)),
      slipped && el('dd.text-caption', null, `prevista ${percent(work.plannedMargin)}`),
    ]
  }

  /** Enquanto não há números, o título não inventa nenhum. */
  function title({ situacao, papel }, count) {
    if (papel === 'campo' || ['vazia', 'carregando', 'erro'].includes(situacao)) return 'Painel'
    if (count === 0) return 'Nenhuma obra pede atenção'
    return count === 1 ? '1 obra pede atenção' : `${count} obras pedem atenção`
  }

  /** Mostra um grupo aos poucos: 200 obras não viram 200 linhas de uma vez. */
  function fill(list, works, row, step) {
    const more = el('button.button.button-secondary', { type: 'button' })
    let shown = 0
    const next = () => {
      list.append(...works.slice(shown, shown + step).map(row))
      shown = Math.min(shown + step, works.length)
      more.textContent = `Mostrar mais ${Math.min(step, works.length - shown)}`
      more.hidden = shown === works.length
      document.dispatchEvent(new Event('ruler:draw'))
    }
    list.replaceChildren()
    list.parentElement.querySelector('.more')?.remove()
    list.after(el('div.more', null, more))
    more.addEventListener('click', next)
    next()
  }

  function entry([due, what, work, value]) {
    return el(
      'li',
      null,
      el(
        'div.entry-text',
        null,
        el('span.entry-name', null, what),
        el('span.text-caption', null, `${work ?? 'Despesa da empresa'}, venceu em ${date(due)}`),
      ),
      el('b', null, reais(value)),
    )
  }

  function overdue(role) {
    // o gestor só vê contas a pagar de obra (RN-44)
    const payable = role === 'gestor' ? PAYABLE.filter(([, , work]) => work) : PAYABLE
    const groups = [['A pagar', payable]]
    if (role !== 'gestor') groups.push(['A receber', RECEIVABLE])
    return groups.map(([name, rows]) =>
      el(
        'section.due-group',
        null,
        el(
          'h3.due-head',
          null,
          el('span.text-title-3', null, name),
          el('span.text-figure-2', null, reais(sum(rows, 3))),
        ),
        el('ul.due', null, rows.map(entry)),
      ),
    )
  }

  function cash(opening) {
    const { until, today, incoming, outgoing } = CASH
    const term = (kind, name, value, extra) =>
      el(`div${kind}`, null, el('dt', null, name), el(`dd.${extra ?? 'text-figure-2'}`, null, value))
    const inOut = [
      term('.is-plus', `A receber até ${date(until)}`, reais(incoming)),
      term('.is-minus', 'A pagar, com as vencidas', reais(outgoing)),
    ]
    if (!opening) {
      const movement = reais(incoming - outgoing).replace('-', '−')
      return [...inOut, term('.is-result', 'Movimento do período', movement, 'text-figure-1')]
    }
    const forecast = reais(today + incoming - outgoing)
    return [
      term('', 'Saldo hoje', reais(today)),
      ...inOut,
      term('.is-result', `Saldo previsto em ${date(until)}`, forecast, 'text-figure-1'),
    ]
  }

  function sharedParts({ situacao, papel }) {
    const seesCash = papel === 'dono'
    const opening = situacao !== 'sem-saldo'
    document.getElementById('vencidas').replaceChildren(...overdue(papel))
    if (!seesCash) document.getElementById('caixa').hidden = true
    document.getElementById('conta-caixa').replaceChildren(...cash(opening))
    document.getElementById('caixa-saldo').hidden = opening
    document.getElementById('caixa-fora').textContent =
      `Fora da conta: ${reais(sum(RECEIVABLE, 3))} a receber que já venceram e ` +
      `${reais(OPEN_LOGS)} em diárias abertas.`
  }

  window.Painel = {
    alert,
    byMargin,
    daysUntil,
    fill,
    marginOf,
    measured,
    needsMe,
    ruler,
    sharedParts,
    title,
    worksFor,
  }
})()

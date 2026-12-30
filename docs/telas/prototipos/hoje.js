// Tela "Hoje", do papel de campo (T080): RF-18, RF-39, RN-20, RN-35, RN-41 e RN-43. Nenhum valor em
// dinheiro existe aqui, nem escondido. Este arquivo guarda o dia e cuida de salvar; cada composição
// desenha do seu jeito.
const Hoje = (() => {
  const { el, icon } = Apoio
  const LIMIT = 1.5
  const NAMES = { 0: '0', 0.5: '½', 1: '1', 1.5: '1½' }
  const SAID = {
    0: 'não trabalhou',
    0.5: 'meia diária',
    1: 'uma diária',
    1.5: 'uma diária e meia',
  }

  const stage = (id, name, progress, measured) => ({ id, name, progress, before: progress, measured })
  const person = (name, trade, logs = {}, elsewhere = 0) => ({ name, trade, logs, elsewhere })

  const reference = () => ({
    stages: [stage('a', 'Alvenaria', 40, '27/12/2026'), stage('b', 'Revestimento', 0, null)],
    crew: [
      person('João Pereira', 'Pedreiro'),
      person('Carlos Souza', 'Servente'),
      person('Ana Ribeiro', 'Azulejista'),
    ],
  })

  const large = () => ({
    stages: [
      stage('a', 'Demolição e retirada de entulho', 100, '12/12/2026'),
      stage('b', 'Alvenaria', 65, '27/12/2026'),
      stage('c', 'Instalações hidráulicas, elétricas e de gás', 30, '22/12/2026'),
      stage('d', 'Revestimento', 0, null),
      stage('e', 'Pintura', 0, null),
    ],
    crew: [
      ...reference().crew,
      person('Maria Aparecida de Albuquerque Nascimento dos Santos', 'Encarregada de acabamento'),
      ...['Edson', 'Rita', 'Paulo', 'Neide', 'Ivo', 'Tereza', 'Caio', 'Lúcia'].map((name, index) =>
        person(`${name} Tavares`, ['Pedreiro', 'Servente', 'Pintor'][index % 3]),
      ),
    ],
  })

  const OTHERS = [person('Marcos Lima', 'Pintor'), person('Edson Farias', 'Eletricista')]

  let day = reference()
  let situation = 'normal'
  let saved = true
  let render = () => {}

  const total = ({ logs }) => Object.values(logs).reduce((sum, value) => sum + value, 0)
  const room = (who, stageId) => LIMIT - total(who) + (who.logs[stageId] ?? 0)

  /** Anota a diária de uma pessoa numa etapa; zero apaga. Passar de 1,5 na obra não é aceito. */
  function log(who, stageId, value) {
    if (value > room(who, stageId)) return false
    if (value === 0) delete who.logs[stageId]
    else who.logs[stageId] = value
    touch()
    return true
  }

  const written = (value) => String(value).replace('.', ',')

  function summary() {
    const logs = day.crew.reduce((sum, who) => sum + total(who), 0)
    const moved = day.stages.filter(({ progress, before }) => progress !== before)
    const parts = [
      logs > 0 && `${written(logs)} ${logs > 1 ? 'diárias' : 'diária'}`,
      ...moved.map(({ name, progress }) => `${name} em ${progress}%`),
    ].filter(Boolean)
    if (parts.length === 0) return 'Nada marcado ainda'
    return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} e ${parts.at(-1)}`
  }

  /** Avisa sem bloquear quando a pessoa já tem diária em outra obra no mesmo dia (RN-41). */
  function crowded(who) {
    const sum = total(who) + who.elsewhere
    if (who.elsewhere === 0 || sum <= LIMIT || total(who) === 0) return null
    return el(
      'p.day-warning',
      null,
      icon('atencao'),
      el(
        'span',
        null,
        `Já tem ${SAID[who.elsewhere]} hoje em outra obra: com esta, passa de uma e meia.`,
      ),
    )
  }

  /** Meia diária por toque. O mais trava no limite da obra e diz por quê (RN-20). */
  function stepper(who, item, onChange) {
    const value = who.logs[item.id] ?? 0
    const change = (step) => () => {
      if (log(who, item.id, value + step)) onChange()
    }
    const full = room(who, item.id) < value + 0.5
    const less = el(
      'button.step',
      { type: 'button', disabled: value === 0, 'aria-label': `Tirar meia diária de ${who.name}` },
      icon('tirar'),
    )
    const add = el(
      'button.step',
      { type: 'button', disabled: full, 'aria-label': `Somar meia diária a ${who.name}` },
      icon('somar'),
    )
    less.addEventListener('click', change(-0.5))
    add.addEventListener('click', change(0.5))
    return el(
      'div.stepper',
      { role: 'group', 'aria-label': `${who.name} em ${item.name}: ${SAID[value]}` },
      less,
      el('b.text-figure-2', { 'aria-hidden': 'true', data: { none: String(value === 0) } }, NAMES[value]),
      add,
    )
  }

  /** A trena de uma etapa, para puxar até onde o serviço chegou. */
  function tape(item) {
    const note = el('p.text-caption.num')
    const write = () => {
      note.textContent = !item.measured
        ? 'Primeiro registro desta etapa'
        : item.progress === item.before
          ? `Sem mudança desde ${item.measured}`
          : `Estava em ${item.before}%, em ${item.measured}`
    }
    write()
    const host = el(
      'div.pull',
      null,
      el('div.ruler', { data: { layout: 'pull', progress: String(item.progress) } }),
      el('input', {
        type: 'range',
        min: 0,
        max: 100,
        step: 1,
        value: item.progress,
        'aria-label': `Progresso de ${item.name}`,
      }),
    )
    host.addEventListener('pull:change', ({ detail }) => {
      item.progress = detail
      write()
      touch()
    })
    return el('div.tape', null, host, note)
  }

  // ---- barra de salvar ----

  const button = document.getElementById('salvar')
  const note = document.getElementById('resumo')
  const failure = document.getElementById('falha')

  function writeBar() {
    const empty = summary() === 'Nada marcado ainda'
    note.replaceChildren(
      ...(saved && !empty ? [icon('feito'), el('span', null, 'Salvo às 16:42')] : [summary()]),
    )
    note.classList.toggle('is-saved', saved && !empty)
    button.disabled = saved || empty
    button.textContent = saved && !empty ? 'Tudo salvo' : 'Salvar o dia'
  }

  function touch() {
    saved = false
    writeBar()
  }

  button.addEventListener('click', () => {
    button.disabled = true
    button.setAttribute('aria-busy', 'true')
    button.textContent = 'Salvando…'
    failure.hidden = true
    setTimeout(() => {
      button.removeAttribute('aria-busy')
      if (situation === 'sem-internet') {
        failure.hidden = false
        failure.scrollIntoView({ block: 'nearest' })
        saved = false
      } else {
        saved = true
      }
      writeBar()
      // o progresso salvo vira o ponto de partida do próximo
      if (saved) for (const item of day.stages) item.before = item.progress
    }, 700)
  })

  // ---- acrescentar quem não estava atribuído (RN-35) ----

  const more = document.getElementById('outros')
  document.getElementById('adicionar')?.addEventListener('click', () => {
    const missing = OTHERS.filter(({ name }) => !day.crew.some((who) => who.name === name))
    document.getElementById('outros-lista').replaceChildren(
      ...missing.map((who) => {
        const add = el(
          'button.pick',
          { type: 'button' },
          el('span', null, el('b', null, who.name), el('span.text-caption', null, who.trade)),
          icon('somar'),
        )
        add.addEventListener('click', () => {
          day.crew.push(person(who.name, who.trade))
          more.close()
          render()
        })
        return el('li', null, add)
      }),
    )
    document.getElementById('outros-vazio').hidden = missing.length > 0
    more.showModal()
  })

  document.addEventListener('proto:state', ({ detail }) => {
    situation = detail.situacao
    day = situation === 'grande' ? large() : reference()
    if (situation === 'sem-equipe') day.crew = []
    if (situation === 'outra-obra') day.crew[0].elsewhere = 1
    saved = situation === 'salvo'
    if (['salvo', 'outra-obra', 'limite'].includes(situation)) {
      const [joao, carlos] = day.crew
      joao.logs = situation === 'limite' ? { a: 1, b: 0.5 } : { a: 1 }
      carlos.logs = { a: 1 }
      day.stages[0].progress = 45
    }
    failure.hidden = true
    render()
    writeBar()
  })

  return {
    LIMIT,
    NAMES,
    SAID,
    crowded,
    get day() {
      return day
    },
    log,
    room,
    set render(run) {
      render = run
    },
    stepper,
    tape,
    total,
    touch,
    written,
  }
})()

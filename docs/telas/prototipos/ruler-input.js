// A trena que se puxa: informar o progresso é levar a boca dela até onde o serviço chegou.
//
//   <div class="pull"><div class="ruler" data-layout="pull" data-progress="40"></div>
//     <input type="range" min="0" max="100" step="1" value="40" aria-label="Progresso da alvenaria"></div>
//
// O dedo manda na posição, sem atraso, e para de 5 em 5; o teclado usa o campo, de 1 em 1. A cada
// mudança o elemento .pull dispara "pull:change" com o valor.
;(() => {
  const STEP = 5

  function connect(host) {
    if (host.dataset.ready !== undefined) return
    host.dataset.ready = ''
    const ruler = host.querySelector('.ruler')
    const field = host.querySelector('input')
    let before = null

    function show(value) {
      if (Number(ruler.dataset.progress) === value) return
      field.value = value
      field.setAttribute('aria-valuetext', `${value}% do serviço feito`)
      ruler.dataset.progress = value
      ruler.dispatchEvent(new Event('ruler:update'))
      host.dispatchEvent(new CustomEvent('pull:change', { detail: value, bubbles: true }))
    }

    function valueAt(clientX) {
      const { left, width } = ruler.querySelector('.ruler-scale').getBoundingClientRect()
      const share = Math.min(Math.max((clientX - left) / width, 0), 1)
      return Math.round((share * 100) / STEP) * STEP
    }

    ruler.addEventListener('pointerdown', (event) => {
      if (field.disabled || event.button !== 0 || before !== null) return
      before = Number(ruler.dataset.progress)
      ruler.setPointerCapture(event.pointerId)
    })
    ruler.addEventListener('pointermove', (event) => {
      if (before === null) return
      ruler.classList.add('ruler-dragging')
      show(valueAt(event.clientX))
    })
    ruler.addEventListener('pointerup', (event) => {
      if (before === null) return
      ruler.classList.remove('ruler-dragging')
      before = null
      show(valueAt(event.clientX))
    })
    // o navegador ficou com o gesto, em geral para rolar a página: a trena volta para onde estava
    ruler.addEventListener('pointercancel', () => {
      if (before === null) return
      const back = before
      before = null
      ruler.classList.remove('ruler-dragging')
      show(back)
    })
    field.addEventListener('input', () => show(Number(field.value)))
    field.setAttribute('aria-valuetext', `${field.value}% do serviço feito`)
  }

  const connectAll = () => document.querySelectorAll('.pull').forEach(connect)
  document.addEventListener('ruler:draw', connectAll)
  connectAll()
})()

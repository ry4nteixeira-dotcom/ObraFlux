// Experimento da amostra: salvar o progresso puxa a trena até o valor novo.
;(() => {
  const ruler = document.getElementById('experimento')
  const field = document.getElementById('valor')
  document.getElementById('progresso').addEventListener('submit', (event) => {
    event.preventDefault()
    ruler.dataset.progress = field.value
    ruler.dispatchEvent(new Event('ruler:update'))
  })
})()

// "Ver de novo": repete a abertura da trena, que nas telas acontece uma vez só.
;(() => {
  const ruler = document.getElementById('abertura')
  document.getElementById('de-novo').addEventListener('click', () => {
    ruler.classList.remove('ruler-pulling')
    void ruler.offsetWidth
    ruler.style.setProperty('--pull-delay', '0ms')
    ruler.classList.add('ruler-pulling')
  })
})()

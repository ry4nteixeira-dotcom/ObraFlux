// Vindo do painel, a trena da obra é a mesma da linha que foi tocada: ela cresce até aqui, e por
// isso não é puxada de novo.
addEventListener('pagereveal', ({ viewTransition }) => {
  if (!viewTransition || !sessionStorage.getItem('trena')) return
  sessionStorage.removeItem('trena')
  document.querySelector('.work .ruler').classList.remove('ruler-pulling')
})

// No celular as seções da obra são um menu: ele fecha quando uma seção é escolhida.
;(() => {
  const sections = document.getElementById('secoes')
  sections.addEventListener('click', (event) => {
    if (event.target.closest('a') && sections.matches(':popover-open')) sections.hidePopover()
  })
})()

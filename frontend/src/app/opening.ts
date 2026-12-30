/**
 * A abertura (MOTION_GUIDELINES §3): a trena da marca é puxada uma vez por visita. Quando ela para,
 * a classe sai do documento e nenhuma troca de tela repete o movimento.
 */
export function watchOpening(): void {
  const end = ({ animationName }: AnimationEvent) => {
    if (animationName !== 'brand-tape') return
    document.documentElement.classList.remove('is-opening')
    document.removeEventListener('animationend', end)
  }
  document.addEventListener('animationend', end)
}

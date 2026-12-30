/** Telas carregadas quando pedidas (RNF-15). */
import { lazy, useState, type ComponentType } from 'react'

/**
 * Depois de baixada, a tela aparece inteira de primeira, sem passar por "Carregando": é até ela que
 * a folha desliza na troca de tela (MOTION_GUIDELINES §3).
 */
export function screenOf<K extends string, P extends object>(
  load: () => Promise<Record<K, ComponentType<P>>>,
  name: K,
) {
  let ready: ComponentType<P> | undefined
  const preload = async () => {
    ready = (await load())[name]
    return { default: ready }
  }
  const Lazy = lazy(preload)

  function Screen(props: P) {
    const [Shown] = useState<ComponentType<P> | typeof Lazy>(() => ready ?? Lazy)
    return <Shown {...props} />
  }
  return Object.assign(Screen, { preload })
}

const IDLE_MS = 1_000

/**
 * Baixa estas telas depois que a atual assentou. Falhar aqui não importa: a tela é pedida de novo
 * quando abrir.
 */
export function preloadWhenIdle(screens: { preload: () => Promise<unknown> }[]): () => void {
  const timer = setTimeout(
    () => void Promise.allSettled(screens.map((screen) => screen.preload())),
    IDLE_MS,
  )
  return () => clearTimeout(timer)
}

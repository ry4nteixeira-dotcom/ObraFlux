// O navegador que o jsdom não tem, e o servidor de mentira, prontos para cada teste de tela.
import { onlineManager } from '@tanstack/react-query'
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'
import { server } from './fake-server'

export const open = (path: string) => window.history.pushState(null, '', path)

export const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })

export const click = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole('button', { name }))

export function prepareScreen(): void {
  beforeEach(() => {
    vi.stubGlobal('fetch', server)
    // o jsdom não implementa a rolagem, o diálogo modal nem o aviso que passa
    vi.stubGlobal('scrollTo', vi.fn())
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true
    }
    HTMLDialogElement.prototype.show = HTMLDialogElement.prototype.showModal
    HTMLDialogElement.prototype.close = function () {
      this.open = false
    }
    open('/')
  })

  afterEach(() => {
    cleanup()
    server.mockReset()
    onlineManager.setOnline(true)
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })
}

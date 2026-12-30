// @vitest-environment jsdom
/** A segunda etapa na entrada e a tela que a liga (SEC-28). */
import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { App } from '../../app/App'
import { answer, me, problem, requests, serve } from '../../test/fake-server'
import { click, open, prepareScreen, type } from '../../test/screen'

prepareScreen()

const signedOut = { 'GET /api/v1/me': problem(401, 'unauthenticated') }
const signedIn = { 'GET /api/v1/me': answer(200, me('owner')) }
const status = (enabled: boolean, left = 0) => answer(200, { enabled, recovery_codes_left: left })
const PASSWORD = 'telhado azul de agosto'

async function typePassword() {
  await screen.findByRole('heading', { name: 'Entrar' })
  type('E-mail', 'ana@exemplo.com')
  type('Senha', PASSWORD)
  click('Entrar')
}

test('asks for the code only when the account has the second step', async () => {
  open('/entrar')
  let tries = 0
  serve({
    ...signedOut,
    'POST /api/v1/auth/login': () =>
      tries++ === 0 ? problem(401, 'second_factor_required')() : answer(200, me('owner'))(),
  })

  render(<App />)
  expect(screen.queryByLabelText('Código de 6 dígitos')).toBeNull()
  await typePassword()

  await screen.findByLabelText('Código de 6 dígitos')
  type('Código de 6 dígitos', '123456')
  click('Entrar')

  await screen.findByRole('link', { name: 'ObraFlux' })
  expect(await requests('POST /api/v1/auth/login')).toEqual([
    { email: 'ana@exemplo.com', password: PASSWORD },
    { email: 'ana@exemplo.com', password: PASSWORD, code: '123456' },
  ])
})

test('turning it on shows the key and then the recovery codes once', async () => {
  open('/conta')
  serve({
    ...signedIn,
    'GET /api/v1/me/two-factor': status(false),
    'POST /api/v1/me/two-factor/setup': answer(200, {
      secret: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567',
      uri: 'otpauth://totp/ObraFlux:ana?secret=ABCDEFGHIJKLMNOPQRSTUVWXYZ234567',
    }),
    'POST /api/v1/me/two-factor/enable': answer(200, {
      recovery_codes: ['aaaa-bbbb-cccc-dddd', 'eeee-ffff-0000-1111'],
    }),
  })

  render(<App />)
  await screen.findByRole('button', { name: 'Começar' })
  type('Sua senha', PASSWORD)
  click('Começar')

  expect(await screen.findByText('ABCD EFGH IJKL MNOP QRST UVWX YZ23 4567')).toBeTruthy()
  const link = screen.getByRole('link', { name: 'Abrir no aplicativo autenticador' })
  expect(link.getAttribute('href')).toContain('otpauth://totp/')
  type('Código de 6 dígitos', '123456')
  click('Ligar')

  expect(await screen.findByText('aaaa-bbbb-cccc-dddd')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Já guardei os códigos' })).toBeTruthy()
})

test('turning it off asks for password and code, and says what was wrong', async () => {
  open('/conta')
  serve({
    ...signedIn,
    'GET /api/v1/me/two-factor': status(true, 7),
    'POST /api/v1/me/two-factor/disable': problem(422, 'validation_error', 'req-1', [
      { field: 'code', code: 'invalid_code' },
    ]),
  })

  render(<App />)
  expect(await screen.findByText(/Restam 7 códigos de recuperação/)).toBeTruthy()
  type('Sua senha', PASSWORD)
  type('Código de 6 dígitos ou de recuperação', '000000')
  click('Desligar')

  expect(await screen.findByText(/Código não confere/)).toBeTruthy()
})

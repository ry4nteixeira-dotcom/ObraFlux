import { existsSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, devices } from '@playwright/test'

const PORT = 8001
const origin = `http://127.0.0.1:${PORT}`
// no computador, as variáveis do banco vêm do .env; no CI, já estão no ambiente
const envFile = existsSync(fileURLToPath(new URL('../.env', import.meta.url)))
  ? '--env-file ../.env '
  : ''
const chromium = process.env.CHROMIUM_PATH
/** O que a API escreve, com os e-mails que ela mandaria: é daqui que os testes tiram os links. */
export const API_LOG = fileURLToPath(new URL('./node_modules/.cache/e2e-api.log', import.meta.url))
mkdirSync(dirname(API_LOG), { recursive: true })

export default defineConfig({
  testDir: './e2e',
  forbidOnly: !!process.env.CI,
  // cada teste cria a própria empresa: podem correr juntos
  fullyParallel: true,
  // as jornadas inteiras medem acessibilidade em quatro larguras, e o WebKit do CI é lento
  timeout: 60_000,
  reporter: 'list',
  use: { baseURL: origin, trace: 'off' },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: chromium ? { executablePath: chromium } : {},
      },
    },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  // a API serve a interface compilada, como publicada: rode `npm run build` antes
  webServer: {
    command: `uv run ${envFile}uvicorn app.main:create_app --factory --port ${PORT} --no-server-header > "${API_LOG}" 2>&1`,
    cwd: '../backend',
    url: `${origin}/api/v1/health`,
    reuseExistingServer: false,
    // a origem é a do próprio teste, para a API aceitar o que as telas enviam (SEC-07)
    env: {
      APP_ENV: 'test',
      APP_ORIGIN: origin,
      // cada teste finge um IP, para o limite de cadastro não misturar os navegadores
      CLIENT_IP_HOPS: '1',
      THROTTLE_KEY: 'chave-usada-so-nos-testes-de-ponta-a-ponta',
      PUBLIC_LINK_KEY: 'outra-chave-usada-so-nos-testes-de-ponta-a-ponta',
    },
  },
})

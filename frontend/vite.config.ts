/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Mesma origem em desenvolvimento, como em produção (D-02)
    proxy: { '/api': 'http://localhost:8000' },
    // as folhas de estilo e a fonte vêm dos protótipos; só essa pasta é liberada fora da interface
    fs: { allow: ['.', '../docs/telas/prototipos'] },
  },
  test: {
    // os testes de ponta a ponta (e2e/) são do Playwright
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
  },
})

import js from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import tseslint from 'typescript-eslint'

export default defineConfig(
  globalIgnores([
    'dist',
    'coverage',
    'playwright-report',
    'test-results',
    'src/lib/api/schema.d.ts',
  ]),
  {
    files: ['scripts/**/*.mjs'],
    languageOptions: { globals: { process: 'readonly', console: 'readonly', URL: 'readonly' } },
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    // SEC-13: nada de HTML montado com texto; o React escapa o que é escrito em JSX
    rules: {
      'no-restricted-syntax': [
        'error',
        ...[
          "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          "Property[key.name='dangerouslySetInnerHTML']",
          "Property[key.value='dangerouslySetInnerHTML']",
          'MemberExpression[property.name=/^(innerHTML|outerHTML|insertAdjacentHTML)$/]',
          'MemberExpression[property.value=/^(innerHTML|outerHTML|insertAdjacentHTML)$/]',
        ].map((selector) => ({
          selector,
          message: 'HTML bruto é proibido (SEC-13): escreva o conteúdo como texto ou JSX.',
        })),
      ],
    },
  },
)

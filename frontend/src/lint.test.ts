import { fileURLToPath } from 'node:url'
import { ESLint } from 'eslint'
import { expect, test } from 'vitest'

const eslint = new ESLint({ cwd: fileURLToPath(new URL('..', import.meta.url)) })

async function brokenRules(code: string): Promise<(string | null)[]> {
  const [result] = await eslint.lintText(code, { filePath: 'src/probe.tsx' })
  return result!.messages.map((message) => message.ruleId)
}

test.each([
  [
    'dangerouslySetInnerHTML',
    `export const A = () => <div dangerouslySetInnerHTML={{ __html: 'x' }} />`,
  ],
  [
    'dangerouslySetInnerHTML as a property',
    `export const p = { dangerouslySetInnerHTML: { __html: 'x' } }`,
  ],
  ['innerHTML', `export function f(el: HTMLElement) { el.innerHTML = 'x' }`],
  ['innerHTML by name', `export function f(el: HTMLElement) { el['innerHTML'] = 'x' }`],
  ['outerHTML', `export function f(el: HTMLElement) { el.outerHTML = 'x' }`],
  [
    'insertAdjacentHTML',
    `export function f(el: HTMLElement) { el.insertAdjacentHTML('beforeend', 'x') }`,
  ],
])('the linter rejects %s (SEC-13)', { timeout: 30_000 }, async (_name, code) => {
  expect(await brokenRules(code)).toContain('no-restricted-syntax')
})

test('ordinary text is still accepted', { timeout: 30_000 }, async () => {
  expect(
    await brokenRules(`export const A = ({ text }: { text: string }) => <p>{text}</p>`),
  ).toEqual([])
})

import { expect, type Page } from '@playwright/test'
import { accessibilityProblems } from './accessibility'

/** WCAG e nada de rolagem lateral, do celular pequeno ao computador (RNF-04, RNF-05). */
export async function expectAccessibleAndFitting(page: Page) {
  for (const width of [320, 360, 768, 1280]) {
    // mais alta que qualquer tela: a barra presa ao pé não cobre nada no instante da medida
    await page.setViewportSize({ width, height: 4000 })
    expect(await accessibilityProblems(page), `em ${width} px`).toEqual([])
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(overflow, `rolagem lateral em ${width} px`).toBeLessThanOrEqual(0)
  }
}

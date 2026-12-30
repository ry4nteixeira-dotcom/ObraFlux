import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'

/** Falhas de WCAG 2.2 AA na tela parada: o que ainda está aparecendo não tem o contraste final. */
export async function accessibilityProblems(page: Page) {
  await page.evaluate(async () => {
    const moves = document
      .getAnimations()
      .filter((move) => Number.isFinite(Number(move.effect?.getComputedTiming().endTime)))
    await Promise.allSettled(moves.map((move) => move.finished))
  })
  const report = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  return report.violations
}

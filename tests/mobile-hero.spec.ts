import { test, expect } from '@playwright/test';
import { openHome } from './helpers';

// Mobile hero regression test (Dec 2026): on a phone the hero slider
// showed a photo ONLY — no name/price/Shop Now text panel. Root cause was
// a stale `.hero-slides { height: 190px; }` rule in the max-width:767px
// block that came AFTER the max-width:640px stacked-layout block, so on a
// <=640px viewport it overruled the 440px height and squeezed the text
// panel to 0px. This test runs at a 390px phone viewport against the LIVE
// site and asserts the text panel is actually visible with real height —
// it fails if the panel is collapsed again. It names no specific product:
// the slide content comes from the live Firestore catalogue.
test.use({ viewport: { width: 390, height: 844 } });

test('mobile hero slider shows text panel with name, price and Shop Now', async ({
  page,
}) => {
  await openHome(page);

  const textPanel = page.locator('.hero-slide.active .hero-slide-text');
  await expect(textPanel).toBeVisible({ timeout: 60_000 });

  // The panel must have real height — the Dec 2026 bug collapsed it to 0.
  const box = await textPanel.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.height).toBeGreaterThan(100);

  await expect(textPanel.locator('.hero-name')).toHaveText(/.+/);
  await expect(textPanel.locator('.hero-sale')).toHaveText(/^Rs [\d,]+$/);
  await expect(textPanel.locator('.hero-cta')).toBeVisible();
  await expect(textPanel.locator('.hero-cta')).toHaveText(/Shop Now/);
});

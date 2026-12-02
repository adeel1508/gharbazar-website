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

  // The Shop Now button must be FULLY inside the slide: a loaded square
  // photo used to stretch the photo panel from 220px to ~366px (its
  // intrinsic height), pushing the price/Shop Now below the slide's
  // bottom edge where overflow:hidden clips them (Dec 2026 — reproduced
  // locally). toBeVisible alone does NOT catch that: Playwright counts a
  // clipped element as visible. The photo panel now has min-height: 0.
  const slidesBox = await page.locator('.hero-slides').boundingBox();
  const ctaBox = await textPanel.locator('.hero-cta').boundingBox();
  expect(slidesBox).not.toBeNull();
  expect(ctaBox).not.toBeNull();
  expect(ctaBox!.y + ctaBox!.height).toBeLessThanOrEqual(
    slidesBox!.y + slidesBox!.height + 1,
  );
});

test('mobile chat button is a compact circle that does not cover hero text', async ({
  page,
}) => {
  await openHome(page);

  // The floating "Need help? Chat with us" button (injected by js/site.js).
  // On phones it must be a compact circular icon button — the old wide
  // pill covered the hero name/price lines (Dec 2026, Adeel's video).
  const chatBtn = page.locator('[data-gb-chat-fab]');
  await expect(chatBtn).toBeVisible();

  const btnBox = await chatBtn.boundingBox();
  expect(btnBox).not.toBeNull();
  expect(btnBox!.width).toBeLessThanOrEqual(64);
  expect(btnBox!.height).toBeLessThanOrEqual(64);
  // Label text hidden on mobile (icon only), link/target unchanged.
  await expect(chatBtn).toHaveCSS('font-size', '0px');
  await expect(chatBtn).toHaveAttribute('href', 'contact.html');

  // Scroll the hero text panel to the bottom of the viewport — the
  // position where the wide pill used to sit on top of the name/price
  // lines — and assert the button covers none of the hero text.
  await page.evaluate(() => {
    const panel = document.querySelector(
      '.hero-slide.active .hero-slide-text',
    );
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    window.scrollTo(0, window.scrollY + rect.bottom - window.innerHeight + 24);
  });
  const btn = (await chatBtn.boundingBox())!;
  for (const sel of ['.hero-name', '.hero-sale', '.hero-cta']) {
    const box = await page
      .locator(`.hero-slide.active .hero-slide-text ${sel}`)
      .boundingBox();
    if (!box) continue;
    const intersects =
      btn.x < box.x + box.width &&
      btn.x + btn.width > box.x &&
      btn.y < box.y + box.height &&
      btn.y + btn.height > box.y;
    expect(intersects).toBe(false);
  }

  // With the Dec 2026 padding fix the name/price/CTA text must END left
  // of the button (its left edge is 72px from the viewport right: 56px
  // button + right:16px) even where the button vertically overlaps the
  // panel — text never runs under it. The panel background may still sit
  // under the button; only the text is asserted here.
  for (const sel of ['.hero-name', '.hero-sale', '.hero-cta']) {
    const box = await page
      .locator(`.hero-slide.active .hero-slide-text ${sel}`)
      .boundingBox();
    if (!box) continue;
    expect(box.x + box.width).toBeLessThanOrEqual(btn.x - 4);
  }
});

test('hero loading skeleton hides once the slider loads', async ({
  page,
}) => {
  await openHome(page);

  // The static skeleton is replaced by the real slider once Firestore
  // connects — it must not linger on top of (or below) the hero.
  await expect(page.locator('#hero-skeleton')).toBeHidden();
  await expect(page.locator('.hero-slide.active')).toBeVisible();
});

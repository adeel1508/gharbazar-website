import { test, expect } from '@playwright/test';
import { openHome } from './helpers';

// 25% OFF is DISPLAY ONLY: originalPrice = round(salePrice / 0.75),
// computed at render time. The sale price (pricePkr) never changes, and
// cart / checkout / order totals still use the sale price.
// Worked examples verified against the spec (29 Nov 2026):
//   1,949 -> 2,599 | 1,999 -> 2,665 | 2,599 -> 3,465
//   3,599 -> 4,799 | 2,299 -> 3,065 | 2,999 -> 3,999 | 1,200 -> 1,600
// Read-only, except the cart test which adds one item to the local cart
// (localStorage only, signed out) and never proceeds to checkout.

const DISCOUNT_CASES = [
  {
    name: 'Cozy Fleece Printed Double Bed Blanket',
    sale: 'Rs 1,949',
    original: 'Rs 2,599',
  },
  {
    name: "Men's Unstitched Boski Plain Suit",
    sale: 'Rs 1,999',
    original: 'Rs 2,665',
  },
  {
    name: 'Stylish Fleece Plain Double Bed Blanket',
    sale: 'Rs 2,599',
    original: 'Rs 3,465',
  },
  {
    name: '3D Panel Fleece Embossed Double Bed Blanket',
    sale: 'Rs 3,599',
    original: 'Rs 4,799',
  },
  {
    name: "Men's Unstitched Wool Plain Suit",
    sale: 'Rs 2,299',
    original: 'Rs 3,065',
  },
  {
    name: "Men's Unstitched Wash And Wear Plain Suit",
    sale: 'Rs 2,999',
    original: 'Rs 3,999',
  },
] as const;

function parsePkr(text: string | null): number {
  return Number((text || '').replace(/[^\d]/g, ''));
}

test('home cards show the exact 25% OFF original price', async ({ page }) => {
  await openHome(page);

  for (const product of DISCOUNT_CASES) {
    const card = page.locator('.product-card', { hasText: product.name });
    await expect(card).toHaveCount(1);
    // Sale price is unchanged.
    await expect(card.locator('.product-price')).toHaveText(product.sale);
    // Struck-through original price: round(sale / 0.75).
    await expect(card.locator('.product-original-price')).toHaveText(
      product.original,
    );
    // Green 25% OFF badge.
    await expect(card.locator('.discount-badge')).toHaveText('25% OFF');
  }
});

test('every home card computes its original price as sale / 0.75', async ({
  page,
}) => {
  await openHome(page);

  // Covers every live product — including ones added after this test was
  // written (e.g. the Rs 1,200 product -> Rs 1,600) — without naming them.
  const count = await page.locator('.product-card').count();
  expect(count).toBeGreaterThanOrEqual(7);
  for (let i = 0; i < count; i++) {
    const card = page.locator('.product-card').nth(i);
    const sale = parsePkr(await card.locator('.product-price').textContent());
    const original = parsePkr(
      await card.locator('.product-original-price').textContent(),
    );
    expect(original).toBe(Math.round(sale / 0.75));
    expect(original).toBeGreaterThan(sale);
    await expect(card.locator('.discount-badge')).toHaveText('25% OFF');
  }
});

test('product detail page shows the same discount', async ({ page }) => {
  await openHome(page);

  const card = page.locator('.product-card', {
    hasText: "Men's Unstitched Boski Plain Suit",
  });
  await card.locator('a', { hasText: 'Details' }).click();
  await expect(page).toHaveURL(/product\.html\?id=/);
  await expect(page.locator('.detail-title')).toHaveText(
    "Men's Unstitched Boski Plain Suit",
  );
  // Sale price unchanged, original = round(1999 / 0.75) = 2665.
  await expect(page.locator('.detail-price')).toHaveText('Rs 1,999');
  await expect(page.locator('.product-original-price').first()).toHaveText(
    'Rs 2,665',
  );
  await expect(page.locator('.discount-badge').first()).toHaveText('25% OFF');
});

test('cart total uses the sale price, not the original price', async ({
  page,
}) => {
  await openHome(page);

  // Start from an empty local cart (a retried test run must not inherit
  // an item added by the previous attempt).
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();
  await expect(page.locator('.product-card').first()).toBeVisible({
    timeout: 60_000,
  });

  // Add one Cozy Fleece Blanket (sale Rs 1,949, original Rs 2,599).
  const card = page.locator('.product-card', {
    hasText: 'Cozy Fleece Printed Double Bed Blanket',
  });
  await card.locator('.product-footer .btn-primary').click();

  // The cart drawer opens and the total is the SALE price.
  await expect(page.locator('#cart-modal')).toHaveClass(/open/);
  await expect(page.locator('#cart-drawer-count')).toHaveText('1');
  await expect(page.locator('#cart-drawer-total')).toHaveText('Rs 1,949');
  await expect(page.locator('#cart-drawer-total')).not.toHaveText('Rs 2,599');
  await expect(
    page.locator('#cart-drawer-items .cart-item-price').first(),
  ).toHaveText('Rs 1,949');
  // Deliberately no checkout click and no order placed.
});

test('product pages never show the supplier name', async ({ page }) => {
  await openHome(page);
  await page.locator('.product-card').first().locator('a', { hasText: 'Details' }).click();
  await expect(page).toHaveURL(/product\.html\?id=/);
  await expect(page.locator('.detail-title')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('body')).not.toContainText('Markaz');
});

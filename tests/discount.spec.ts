import { test, expect } from '@playwright/test';
import { openHome } from './helpers';

// 25% OFF is DISPLAY ONLY: originalPrice = round(salePrice / 0.75),
// computed at render time. The sale price (pricePkr) never changes, and
// cart / checkout / order totals still use the sale price.
// Every check below is data-driven against the live catalogue — no
// product is named, because the storefront renders only the live
// Firestore `products` collection and the catalogue changes as the owner
// adds/deletes products. (The old hard-coded product names failed from
// ~25 Nov 2026, when the Firestore catalogue went live.)
// Read-only, except the cart test which adds one item to the local cart
// (localStorage only, signed out) and never proceeds to checkout.

function parsePkr(text: string | null): number {
  return Number((text || '').replace(/[^\d]/g, ''));
}

// "Rs 2,599" — the same formatting the site uses (formatPkr in js/app.js).
function formatPkr(amount: number): string {
  return 'Rs ' + amount.toLocaleString('en-US');
}

test('home cards show the exact 25% OFF original price', async ({ page }) => {
  await openHome(page);

  // Every live card's struck-through original must be the exact
  // formatted round(sale / 0.75).
  const count = await page.locator('.product-card').count();
  expect(count).toBeGreaterThanOrEqual(1);
  for (let i = 0; i < count; i++) {
    const card = page.locator('.product-card').nth(i);
    const sale = parsePkr(await card.locator('.product-price').textContent());
    await expect(card.locator('.product-original-price')).toHaveText(
      formatPkr(Math.round(sale / 0.75)),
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

  // First live card, whatever it is: read its name and sale price, then
  // check the detail page shows the same discount for it.
  const card = page.locator('.product-card').first();
  const name = ((await card.locator('.product-name').textContent()) || '').trim();
  const saleText = ((await card.locator('.product-price').textContent()) || '').trim();
  const sale = parsePkr(saleText);
  expect(name).toBeTruthy();
  expect(sale).toBeGreaterThan(0);

  await card.locator('a.btn-secondary').click();
  await expect(page).toHaveURL(/product\.html\?id=/);
  await expect(page.locator('.detail-title')).toHaveText(name);
  // Sale price unchanged, original = round(sale / 0.75).
  await expect(page.locator('.detail-price')).toHaveText(saleText);
  await expect(page.locator('.product-original-price').first()).toHaveText(
    formatPkr(Math.round(sale / 0.75)),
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

  // Sale and original prices of the first live card, whatever it is.
  const card = page.locator('.product-card').first();
  const saleText = ((await card.locator('.product-price').textContent()) || '').trim();
  const originalText = ((await card.locator('.product-original-price').textContent()) || '').trim();
  expect(parsePkr(saleText)).toBeGreaterThan(0);

  await card.locator('.product-footer .btn-primary').click();

  // The cart drawer opens and the total is the SALE price.
  await expect(page.locator('#cart-modal')).toHaveClass(/open/);
  await expect(page.locator('#cart-drawer-count')).toHaveText('1');
  await expect(page.locator('#cart-drawer-total')).toHaveText(saleText);
  await expect(page.locator('#cart-drawer-total')).not.toHaveText(originalText);
  await expect(
    page.locator('#cart-drawer-items .cart-item-price').first(),
  ).toHaveText(saleText);
  // Deliberately no checkout click and no order placed.
});

test('product pages never show the supplier name', async ({ page }) => {
  await openHome(page);
  await page.locator('.product-card').first().locator('a', { hasText: 'Details' }).click();
  await expect(page).toHaveURL(/product\.html\?id=/);
  await expect(page.locator('.detail-title')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('body')).not.toContainText('Markaz');
});

// Per-product discount (Dec 2026): a product may carry discountPct
// (set in the admin add/edit form, the same field name the app uses).
// Display rule: original = round(sale / (1 - pct/100)) with that
// product's pct, and 25% when the field is absent. The sale price never
// changes. These checks run against the render helpers directly — no
// live product has a custom discount set yet, and no live data is
// changed here. (The ?v=10 in the import must match the app.js version
// the pages import — bumped with the loading-experience fix, Dec 2026.)
test('per-product discount helpers use discountPct when present, 25% otherwise', async ({
  page,
}) => {
  await openHome(page);
  const r = await page.evaluate(async () => {
    const m = await import('./js/app.js?v=10');
    return {
      absent: m.discountPctOf({}),
      nullField: m.discountPctOf({ discountPct: null }),
      forty: m.discountPctOf({ discountPct: 40 }),
      zero: m.discountPctOf({ discountPct: 0 }),
      outOfRange: m.discountPctOf({ discountPct: 99 }),
      negative: m.discountPctOf({ discountPct: -5 }),
      origDefault: m.originalPricePkr(1900),
      orig40: m.originalPricePkr(1900, 40),
      orig0: m.originalPricePkr(1900, 0),
    };
  });
  expect(r.absent).toBe(25);
  expect(r.nullField).toBe(25);
  expect(r.forty).toBe(40);
  expect(r.zero).toBe(0);
  expect(r.outOfRange).toBe(90);
  expect(r.negative).toBe(0);
  expect(r.origDefault).toBe(Math.round(1900 / 0.75));
  expect(r.orig40).toBe(Math.round(1900 / 0.6));
  expect(r.orig0).toBe(1900);
});

test('admin add/edit form has a Discount % field', async ({ page }) => {
  // Read-only: the form markup is in the DOM even before admin login.
  await page.goto('admin.html?cb=' + Date.now());
  const field = page.locator('#edit-discount');
  await expect(field).toHaveCount(1);
  await expect(field).toHaveAttribute('min', '0');
  await expect(field).toHaveAttribute('max', '90');
  await expect(field).toHaveValue('25');
});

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

// Two-price discount model (Dec 2026): the admin enters a Discounted
// Price (sale, pricePkr) and optionally an Original Price
// (originalPricePkr). The % is DERIVED from the two prices —
// discountPctFromPrices(sale, original) — never typed. Display rule:
// original present and > sale -> that stored original + the derived %;
// otherwise the derived original = round(sale / (1 - pct/100)) with
// discountPct when present, 25% when absent. No live product has an
// original price set yet, and no live data is changed here. (The ?v=11
// in the import must match the app.js version the pages import.)
test('two-price discount helpers derive % from prices, 25% otherwise', async ({
  page,
}) => {
  await openHome(page);
  const r = await page.evaluate(async () => {
    const m = await import('./js/app.js?v=11');
    return {
      // discountPctFromPrices(sale, original)
      from25: m.discountPctFromPrices(1900, 2533),
      from50: m.discountPctFromPrices(1900, 3800),
      fromEqual: m.discountPctFromPrices(1900, 1900),
      fromLower: m.discountPctFromPrices(1900, 1500),
      fromZeroSale: m.discountPctFromPrices(0, 2500),
      fromClamped: m.discountPctFromPrices(100, 2000),
      // discountPctOf: stored original wins, then legacy discountPct, then 25
      absent: m.discountPctOf({}),
      nullField: m.discountPctOf({ discountPct: null }),
      storedOrig: m.discountPctOf({ pricePkr: 1900, originalPricePkr: 2533 }),
      storedOrig50: m.discountPctOf({ pricePkr: 1900, originalPricePkr: 3800 }),
      origNotAboveSale: m.discountPctOf({ pricePkr: 1900, originalPricePkr: 1500 }),
      forty: m.discountPctOf({ discountPct: 40 }),
      zero: m.discountPctOf({ discountPct: 0 }),
      outOfRange: m.discountPctOf({ discountPct: 99 }),
      negative: m.discountPctOf({ discountPct: -5 }),
      // originalPricePkr helper UNCHANGED (derived helper, still used)
      origDefault: m.originalPricePkr(1900),
      orig40: m.originalPricePkr(1900, 40),
      orig0: m.originalPricePkr(1900, 0),
      // displayOriginalPricePkr: stored original vs derived
      displayStored: m.displayOriginalPricePkr({ pricePkr: 1900, originalPricePkr: 2500 }),
      displayDerived: m.displayOriginalPricePkr({ pricePkr: 1900 }),
      displayOrigNotAbove: m.displayOriginalPricePkr({ pricePkr: 1900, originalPricePkr: 1500 }),
    };
  });
  expect(r.from25).toBe(25);
  expect(r.from50).toBe(50);
  expect(r.fromEqual).toBe(0);
  expect(r.fromLower).toBe(0);
  expect(r.fromZeroSale).toBe(0);
  expect(r.fromClamped).toBe(90);
  expect(r.absent).toBe(25);
  expect(r.nullField).toBe(25);
  expect(r.storedOrig).toBe(25);
  expect(r.storedOrig50).toBe(50);
  expect(r.origNotAboveSale).toBe(25);
  expect(r.forty).toBe(40);
  expect(r.zero).toBe(0);
  expect(r.outOfRange).toBe(90);
  expect(r.negative).toBe(0);
  expect(r.origDefault).toBe(Math.round(1900 / 0.75));
  expect(r.orig40).toBe(Math.round(1900 / 0.6));
  expect(r.orig0).toBe(1900);
  expect(r.displayStored).toBe(2500);
  expect(r.displayDerived).toBe(Math.round(1900 / 0.75));
  expect(r.displayOrigNotAbove).toBe(Math.round(1900 / 0.75));
});

// Original price <= sale price -> 0% -> no badge, no struck price.
// The pages render the badge/struck price only when discountPctOf(p) > 0,
// so the helper returning 0 IS the no-badge condition.
test('original price at or below sale means no discount badge', async ({
  page,
}) => {
  await openHome(page);
  const r = await page.evaluate(async () => {
    const m = await import('./js/app.js?v=11');
    return {
      equalWithZeroPct: m.discountPctOf({ pricePkr: 1900, originalPricePkr: 1900, discountPct: 0 }),
      belowWithZeroPct: m.discountPctOf({ pricePkr: 1900, originalPricePkr: 1500, discountPct: 0 }),
    };
  });
  expect(r.equalWithZeroPct).toBe(0);
  expect(r.belowWithZeroPct).toBe(0);
  // 0% is not > 0, so the templates render neither badge nor struck price.
  expect(r.equalWithZeroPct > 0).toBe(false);
  expect(r.belowWithZeroPct > 0).toBe(false);
});

test('admin add/edit form has two price fields and a live discount preview', async ({ page }) => {
  // Read-only: the form markup is in the DOM even before admin login.
  await page.goto('admin.html?cb=' + Date.now());
  // Discounted Price (Rs) * keeps the old #edit-price id (it IS the sale price).
  await expect(page.locator('#edit-price')).toHaveCount(1);
  // Original Price (Rs) — new field, empty by default.
  const original = page.locator('#edit-original-price');
  await expect(original).toHaveCount(1);
  await expect(original).toHaveValue('');
  // Live preview line under the price fields.
  const preview = page.locator('#edit-discount-preview');
  await expect(preview).toHaveCount(1);
  await expect(preview).toHaveText('No original price — the 25% store default will show.');
  // The old typed Discount % field is gone.
  await expect(page.locator('#edit-discount')).toHaveCount(0);

  // The form card is hidden before admin login, so drive the inputs
  // via dispatched input events (the same events real typing fires)
  // instead of fill(), which needs a visible element.
  const setPrices = (sale: string, original: string) =>
    page.evaluate(
      ({ sale, original }) => {
        const saleEl = document.getElementById('edit-price') as HTMLInputElement;
        const origEl = document.getElementById('edit-original-price') as HTMLInputElement;
        saleEl.value = sale;
        saleEl.dispatchEvent(new Event('input', { bubbles: true }));
        origEl.value = original;
        origEl.dispatchEvent(new Event('input', { bubbles: true }));
      },
      { sale, original },
    );

  // Typing an original above the sale shows the computed % OFF...
  await setPrices('1900', '3800');
  await expect(preview).toHaveText('50% OFF — original Rs 3,800, sale Rs 1,900');
  // ...and an original at/below the sale warns that no discount shows.
  await setPrices('1900', '1500');
  await expect(preview).toHaveText(
    'No discount will show — original price must be higher than the discounted price.',
  );
  // Clearing it returns to the 25% default message.
  await setPrices('1900', '');
  await expect(preview).toHaveText('No original price — the 25% store default will show.');
});

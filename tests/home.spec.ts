import { test, expect } from '@playwright/test';
import { openHome } from './helpers';

// The storefront renders the saved 8-product catalogue IMMEDIATELY on
// load (subscribeProducts in js/app.js fires the callback with
// BUILT_IN_PRODUCTS first), then swaps in the live Firestore `products`
// collection when the first snapshot arrives — so a slow connection shows
// products at once instead of a stuck loading banner, and the live
// catalogue still wins in the end. The catalogue changes as the
// owner adds/deletes products, so NO test here names a specific product,
// category or price: every check below reads what is actually live and
// asserts the behaviour against it. (The old hard-coded 7 built-in
// products failed from ~25 Nov 2026, when the Firestore catalogue went
// live — none of them exists there any more — and each missing card
// burned a full 30 s expect timeout, which is why E2E runs took
// 76 minutes.)

// "Rs 1,949" -> 1949. Used to check price-chip filtering and sorting,
// which must run on the SALE price, never the struck-through original.
function parsePkr(text: string): number {
  return Number(text.replace(/[^\d]/g, ''));
}

test('home page shows live products with names and prices', async ({ page }) => {
  await openHome(page);

  const count = await page.locator('.product-card').count();
  expect(count).toBeGreaterThanOrEqual(1);

  for (let i = 0; i < count; i++) {
    const card = page.locator('.product-card').nth(i);
    const name = ((await card.locator('.product-name').textContent()) || '').trim();
    expect(name).toBeTruthy();
    await expect(card.locator('.product-price')).toHaveText(/^Rs [\d,]+$/);
  }
});

test('search box filters products', async ({ page }) => {
  await openHome(page);

  const total = await page.locator('.product-card').count();
  expect(total).toBeGreaterThanOrEqual(1);

  // A word taken from the first live card's own name must match cards.
  const firstName = (
    (await page
      .locator('.product-card')
      .first()
      .locator('.product-name')
      .textContent()) || ''
  ).trim();
  const word = firstName
    .split(/\s+/)
    .find((w) => w.replace(/[^A-Za-z]/g, '').length >= 4);
  expect(word).toBeTruthy();

  await page.locator('#search-input').fill(word!.toLowerCase());
  await expect
    .poll(async () => page.locator('.product-card').count(), {
      timeout: 10_000,
    })
    .toBeGreaterThanOrEqual(1);
  expect(await page.locator('.product-card').count()).toBeLessThanOrEqual(
    total,
  );

  // A term that matches nothing shows the empty state, not a stale grid.
  await page.locator('#search-input').fill('zzzznomatch');
  await expect(page.locator('.product-card')).toHaveCount(0);
  await expect(page.locator('.empty-state')).toBeVisible();

  // Clearing the search brings the full catalogue back.
  await page.locator('#search-input').fill('');
  await expect(page.locator('.product-card')).toHaveCount(total);
});

test('category filter chips work', async ({ page }) => {
  await openHome(page);

  const total = await page.locator('.product-card').count();
  expect(total).toBeGreaterThanOrEqual(1);

  // Chips are rebuilt from the live catalogue: ALL first, then one per
  // live category, with the raw stored value in data-category (e.g.
  // "Men's Suits" — never assume BLANKETS / MENS_SUITS exist).
  const chips = page.locator('.filter-btn[data-category]');
  expect(await chips.count()).toBeGreaterThanOrEqual(2); // ALL + a category
  const firstCategory = await chips.nth(1).getAttribute('data-category');
  expect(firstCategory).toBeTruthy();
  expect(firstCategory).not.toBe('ALL');

  await chips.nth(1).click();
  const filtered = await page.locator('.product-card').count();
  expect(filtered).toBeGreaterThanOrEqual(1);
  expect(filtered).toBeLessThanOrEqual(total);

  await page.locator('.filter-btn[data-category="ALL"]').click();
  await expect(page.locator('.product-card')).toHaveCount(total);
});

test('hero slider shows featured products with a discount badge', async ({
  page,
}) => {
  await openHome(page);

  // Hero slides are .hero-slide, NOT .product-card — they must never be
  // counted as products (see the card-count tests above).
  await expect(page.locator('#hero-slider')).toBeVisible();
  const slideCount = await page.locator('.hero-slide').count();
  expect(slideCount).toBeGreaterThanOrEqual(1);
  expect(slideCount).toBeLessThanOrEqual(5);
  await expect(page.locator('.hero-dot')).toHaveCount(slideCount);
  await expect(
    page.locator('.hero-slide').first().locator('.discount-badge'),
  ).toHaveText('25% OFF');

  // The next arrow moves the slider: the active dot changes.
  const activeIndex = async () =>
    page.evaluate(() => {
      const dots = [...document.querySelectorAll('.hero-dot')];
      return dots.findIndex((d) => d.classList.contains('active'));
    });
  const before = await activeIndex();
  await page.locator('#hero-next').click();
  await expect
    .poll(activeIndex, { timeout: 10_000 })
    .not.toBe(before);
});

test('category strip, price chips and sort run on sale prices', async ({
  page,
}) => {
  await openHome(page);

  // Category icon strip: one icon per filter chip.
  await expect(page.locator('.category-strip')).toBeVisible();
  expect(await page.locator('.category-strip .cat-icon').count()).toBeGreaterThanOrEqual(2);

  // Shop by Price: "Under Rs 2,000" leaves only cards whose SALE price
  // is below 2,000 (the struck-through original may be above it).
  await page.locator('.price-chip[data-price-range="UNDER_2000"]').click();
  const cheapPrices = await page
    .locator('.product-card .product-price')
    .allTextContents();
  expect(cheapPrices.length).toBeGreaterThanOrEqual(1);
  for (const text of cheapPrices) {
    expect(parsePkr(text)).toBeLessThan(2000);
  }

  // Back to all prices, then sort low-to-high by sale price.
  await page.locator('.price-chip[data-price-range="ALL"]').click();
  expect(await page.locator('.product-card').count()).toBeGreaterThanOrEqual(7);
  await page.locator('#sort-select').selectOption('PRICE_LOW_HIGH');
  const sortedPrices = (
    await page.locator('.product-card .product-price').allTextContents()
  ).map(parsePkr);
  expect(sortedPrices.length).toBeGreaterThanOrEqual(7);
  for (let i = 1; i < sortedPrices.length; i++) {
    expect(sortedPrices[i]).toBeGreaterThanOrEqual(sortedPrices[i - 1]);
  }
});

test('trust badges and blue footer are present', async ({ page }) => {
  await openHome(page);

  await expect(page.locator('.trust-badges')).toBeVisible();
  await expect(page.locator('.trust-badges')).toContainText(
    'Cash on Delivery',
  );
  await expect(page.locator('.trust-badges')).toContainText('Free Delivery');
  await expect(page.locator('.trust-badges')).toContainText('7-Day Return');

  await expect(page.locator('.footer-inner')).toBeVisible();
});

test('hamburger opens the mobile navigation drawer', async ({ page }) => {
  // The hamburger is display:none on desktop (CSS: only shown below
  // 768px), so this test runs at a phone viewport.
  await openHome(page);
  await page.setViewportSize({ width: 390, height: 844 });

  await expect(page.locator('#hamburger-btn')).toBeVisible();
  await page.locator('#hamburger-btn').click();
  await expect(page.locator('#nav-drawer')).toHaveClass(/open/);
  await expect(
    page.locator('#nav-drawer a[href="returns.html"]'),
  ).toBeVisible();
  await page.locator('#drawer-close').click();
  await expect(page.locator('#nav-drawer')).not.toHaveClass(/open/);
});

test('home page never shows the supplier name', async ({ page }) => {
  await openHome(page);
  await expect(page.locator('body')).not.toContainText('Markaz');
});

test('slow connection shows saved products fast, then swaps in live products', async ({
  page,
}) => {
  // Simulates slow mobile data (~22 K/s, Adeel's screenshot 3 Dec 2026):
  // every Firestore response is delayed 20 s. The homepage must NOT sit
  // blank on a loading banner — the saved catalogue renders at once, a
  // slow-connection note appears at ~10 s, and the live products still
  // replace the saved ones when the delayed snapshot arrives.
  await page.route('**/firestore.googleapis.com/**', async (route) => {
    await new Promise((r) => setTimeout(r, 20_000));
    await route.continue();
  });

  // Do NOT wait for live data here — that is the thing under test.
  await openHome(page, { waitForLive: false });

  // Saved catalogue renders immediately: exactly the 8 built-ins.
  await expect(page.locator('.product-card')).toHaveCount(8);
  await expect(page.locator('#sync-text')).toHaveText(
    /Loading products\.\.\.|Slow connection/,
  );

  // At ~10 s the timeout fires: slow-connection note, saved products stay.
  await expect(page.locator('#sync-text')).toHaveText(/Slow connection/, {
    timeout: 15_000,
  });
  await expect(page.locator('.product-card')).toHaveCount(8);

  // Release the delay: a 20 s hold on EVERY Firestore request breaks
  // the SDK's stream lifecycle (it fires an empty from-cache snapshot
  // and its retries get held again too), so the live snapshot can never
  // arrive while the route is armed. With the route off, the SDK
  // re-establishes the stream and the live products replace the saved
  // ones — more than 8 cards, and the banner hides after briefly
  // showing "Products loaded" (the text is only visible ~1.5 s, so
  // hidden is the stable assertion).
  await page.unroute('**/firestore.googleapis.com/**');
  await expect(page.locator('#sync-banner')).toBeHidden({
    timeout: 60_000,
  });
  await expect
    .poll(async () => page.locator('.product-card').count(), {
      timeout: 30_000,
    })
    .toBeGreaterThan(8);

  // The banner never names the backend or the project.
  await expect(page.locator('#sync-text')).not.toContainText('Firestore');
});

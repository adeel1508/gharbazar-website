import { test, expect } from '@playwright/test';
import { openHome } from './helpers';

// The homepage opens on skeletons — never on a loading banner (removed
// Dec 2026) and never on the saved 8-product catalogue (BUILT_IN_PRODUCTS
// is never rendered any more; all 8 were deleted from the live catalogue).
// The first render comes from the last-live cache in localStorage when it
// exists, else the live Firestore `products` collection when its snapshot
// arrives. The catalogue changes as the owner adds/deletes products, so
// NO test here names a specific product, category or price: every check
// below reads what is actually live and asserts the behaviour against it.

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

test('slow connection shows skeletons, never a loading banner or saved products', async ({
  page,
}) => {
  // Simulates slow mobile data (~22 K/s, Adeel's screenshot 3 Dec 2026):
  // every Firestore response is delayed 20 s. The homepage must open
  // like any other shop — skeletons only, no "Loading products..." banner
  // (removed Dec 2026), and the deleted saved catalogue must never
  // render: no product cards at all until live data arrives. A small
  // retry button appears at ~15 s; the live products still replace the
  // skeletons when the delayed snapshot arrives.
  await page.route('**/firestore.googleapis.com/**', async (route) => {
    await new Promise((r) => setTimeout(r, 20_000));
    await route.continue();
  });

  // Do NOT wait for live data here — that is the thing under test.
  await openHome(page, { waitForLive: false });

  // Skeletons only: no cards, no loading text, no banner element, and
  // none of the deleted saved products (e.g. the Cozy Fleece blanket
  // from Adeel's screenshot).
  await expect(page.locator('.product-card')).toHaveCount(0);
  await expect(page.locator('#hero-skeleton')).toBeVisible();
  await expect(page.locator('#grid-skeleton')).toBeVisible();
  await expect(page.locator('body')).not.toContainText('Loading products');
  await expect(page.locator('body')).not.toContainText('Products loaded');
  await expect(page.locator('body')).not.toContainText('Cozy Fleece');
  await expect(page.locator('#sync-banner')).toHaveCount(0);
  await expect(page.locator('#load-retry')).toBeHidden();

  // At ~15 s the retry affordance appears; still no cards, no banner.
  await expect(page.locator('#load-retry')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('.product-card')).toHaveCount(0);

  // Release the delay: a 20 s hold on EVERY Firestore request breaks
  // the SDK's stream lifecycle (it fires an empty from-cache snapshot
  // and its retries get held again too), so the live snapshot can never
  // arrive while the route is armed. With the route off, the SDK
  // re-establishes the stream and the live products replace the
  // skeletons.
  await page.unroute('**/firestore.googleapis.com/**');
  await expect
    .poll(async () => page.locator('.product-card').count(), {
      timeout: 30_000,
    })
    .toBeGreaterThan(8);
  await expect(page.locator('#hero-skeleton')).toBeHidden();
  await expect(page.locator('#grid-skeleton')).toBeHidden();
  await expect(page.locator('#load-retry')).toBeHidden();

  // The page never names the backend or the project.
  await expect(page.locator('body')).not.toContainText('Firestore');
});

test('repeat visit renders the last-live cache instantly, no loading text', async ({
  page,
}) => {
  // Seed the last-live cache, then block Firestore entirely: the page
  // must render the cached products at once — skeletons gone, no
  // loading text, no banner — and the deleted saved catalogue must not
  // appear.
  const cached = [
    {
      id: 'prod_1796221847531',
      name: 'Cached Test Suit',
      pricePkr: 1900,
      category: 'MENS_SUITS',
      fabric: 'Boski',
      size: '4 Meter',
      shortSpec: 'Cached',
      specs: [],
      description: '',
      imageKey: 'suit_boski',
      imageUri: null,
      imageUris: [],
      inStock: true,
      stockQuantity: 15,
      discountPct: 25,
      updatedAtMillis: 1796221847531,
    },
    {
      id: 'prod_1796221848531',
      name: 'Cached Test Blanket',
      pricePkr: 2599,
      category: 'BLANKETS',
      fabric: 'Fleece',
      size: 'Double Bed',
      shortSpec: 'Cached',
      specs: [],
      description: '',
      imageKey: 'blanket_plain_blue',
      imageUri: null,
      imageUris: [],
      inStock: true,
      stockQuantity: 15,
      discountPct: 25,
      updatedAtMillis: 1796221848531,
    },
  ];
  await page.addInitScript((products) => {
    localStorage.setItem(
      'zango-products-cache',
      JSON.stringify({ savedAt: Date.now(), products }),
    );
  }, cached);
  await page.route('**/firestore.googleapis.com/**', (route) =>
    route.abort(),
  );

  await openHome(page, { waitForLive: false });

  await expect(page.locator('.product-card')).toHaveCount(2);
  await expect(page.locator('body')).toContainText('Cached Test Suit');
  await expect(page.locator('body')).toContainText('Cached Test Blanket');
  await expect(page.locator('#grid-skeleton')).toBeHidden();
  await expect(page.locator('#hero-skeleton')).toBeHidden();
  await expect(page.locator('body')).not.toContainText('Loading products');
  await expect(page.locator('body')).not.toContainText('Cozy Fleece');
});

test('stale cache is ignored: skeletons, no saved products', async ({
  page,
}) => {
  // A cache older than 7 days must be ignored silently — skeletons only,
  // and the deleted saved catalogue must not appear as a fallback.
  await page.addInitScript(() => {
    localStorage.setItem(
      'zango-products-cache',
      JSON.stringify({
        savedAt: Date.now() - 8 * 24 * 60 * 60 * 1000,
        products: [
          {
            id: 'prod_1796221847531',
            name: 'Stale Cached Suit',
            pricePkr: 1900,
            category: 'MENS_SUITS',
            imageKey: 'suit_boski',
            inStock: true,
            stockQuantity: 15,
          },
        ],
      }),
    );
  });
  await page.route('**/firestore.googleapis.com/**', (route) =>
    route.abort(),
  );

  await openHome(page, { waitForLive: false });

  await expect(page.locator('.product-card')).toHaveCount(0);
  await expect(page.locator('#grid-skeleton')).toBeVisible();
  await expect(page.locator('body')).not.toContainText('Stale Cached Suit');
  await expect(page.locator('body')).not.toContainText('Cozy Fleece');
  await expect(page.locator('body')).not.toContainText('Loading products');
});

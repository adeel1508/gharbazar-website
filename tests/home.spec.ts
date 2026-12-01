import { test, expect } from '@playwright/test';
import { openHome } from './helpers';

// The 7 products the store must always show, with their exact prices.
// (Counts use "at least" so a temporary extra test product, or a future
// real product, does not break these checks.)
// NOTE: the catalogue used to have 8 products. The owner deleted
// "Men's Unstitched Cotton Plain Suit" (Rs 3,099) himself on 2026-11-25
// and said NOT to re-add it — so 7 is the correct count now.
const EXPECTED_PRODUCTS = [
  { name: 'Cozy Fleece Printed Double Bed Blanket', price: 'Rs 1,949' },
  { name: 'Fleece Printed Double Bed Blanket Navy White', price: 'Rs 1,949' },
  { name: 'Stylish Fleece Plain Double Bed Blanket', price: 'Rs 2,599' },
  { name: '3D Panel Fleece Embossed Double Bed Blanket', price: 'Rs 3,599' },
  { name: "Men's Unstitched Boski Plain Suit", price: 'Rs 1,999' },
  { name: "Men's Unstitched Wool Plain Suit", price: 'Rs 2,299' },
  { name: "Men's Unstitched Wash And Wear Plain Suit", price: 'Rs 2,999' },
] as const;

// "Rs 1,949" -> 1949. Used to check price-chip filtering and sorting,
// which must run on the SALE price, never the struck-through original.
function parsePkr(text: string): number {
  return Number(text.replace(/[^\d]/g, ''));
}

test('home page shows all 7 products with exact prices', async ({ page }) => {
  await openHome(page);

  // At least the 7 real products (a temporary extra test product, or a
  // future real product, must not break this check).
  expect(await page.locator('.product-card').count()).toBeGreaterThanOrEqual(7);

  for (const product of EXPECTED_PRODUCTS) {
    const card = page.locator('.product-card', { hasText: product.name });
    await expect(card).toHaveCount(1);
    await expect(card.locator('.product-price')).toHaveText(product.price);
  }
});

test('search box filters products', async ({ page }) => {
  await openHome(page);

  await page.locator('#search-input').fill('blanket');
  // Only the 4 blankets match; no suit card may be visible.
  await expect(
    page.locator('.product-card', { hasText: 'Suit' }),
  ).toHaveCount(0);
  expect(
    await page.locator('.product-card', { hasText: 'Blanket' }).count(),
  ).toBeGreaterThanOrEqual(4);

  // Clearing the search brings the full catalogue back.
  await page.locator('#search-input').fill('');
  expect(await page.locator('.product-card').count()).toBeGreaterThanOrEqual(7);
});

test('category filter chips work', async ({ page }) => {
  await openHome(page);

  await page.locator('.filter-btn[data-category="BLANKETS"]').click();
  await expect(
    page.locator('.product-card', { hasText: 'Suit' }),
  ).toHaveCount(0);
  expect(
    await page.locator('.product-card', { hasText: 'Blanket' }).count(),
  ).toBeGreaterThanOrEqual(4);

  await page.locator('.filter-btn[data-category="MENS_SUITS"]').click();
  await expect(
    page.locator('.product-card', { hasText: 'Blanket' }),
  ).toHaveCount(0);
  expect(
    await page.locator('.product-card', { hasText: 'Suit' }).count(),
  ).toBeGreaterThanOrEqual(3);

  await page.locator('.filter-btn[data-category="ALL"]').click();
  expect(await page.locator('.product-card').count()).toBeGreaterThanOrEqual(7);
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

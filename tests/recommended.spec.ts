import { test, expect } from '@playwright/test';
import { openHome } from './helpers';

// Recommended Products (Dec 2026): below the details on product.html,
// up to 8 other live products — same category first (raw category
// equality), then other categories to fill; never the current product.
// Data comes only from the live Firestore snapshot on the page (no
// built-in fallback, deleted products never appear); the section hides
// when there is nothing else to recommend. Read-only: no orders, no
// Firestore writes — these tests only read the public pages and click
// through to another detail page.

async function openFirstProductOfCategory(page, categoryLabel: string) {
  await openHome(page);
  const cards = page.locator('.product-card');
  const count = await cards.count();
  for (let i = 0; i < count; i++) {
    const tag = ((await cards.nth(i).locator('.category-tag').textContent()) || '').trim();
    if (tag === categoryLabel) {
      const name = ((await cards.nth(i).locator('.product-name').textContent()) || '').trim();
      await cards.nth(i).locator('a.btn-secondary').click();
      await expect(page).toHaveURL(/product\.html\?id=/);
      await expect(page.locator('.detail-title')).toHaveText(name);
      return { name, category: categoryLabel };
    }
  }
  throw new Error(`No live product found in category ${categoryLabel}`);
}

test('detail page shows Recommended Products without the current product', async ({
  page,
}) => {
  const { name } = await openFirstProductOfCategory(page, "Men's Suits");

  const section = page.locator('#recommended-section');
  await expect(section).toBeVisible();
  await expect(section.locator('h2')).toHaveText('Recommended Products');
  const recCards = section.locator('.recommended-card');
  const count = await recCards.count();
  expect(count).toBeGreaterThanOrEqual(1);
  expect(count).toBeLessThanOrEqual(8);

  // The current product's name never appears among the recommendations.
  for (let i = 0; i < count; i++) {
    await expect(recCards.nth(i).locator('.product-name')).not.toHaveText(name);
  }
  // Recommended cards show the same 25% OFF display as the grid.
  await expect(recCards.first().locator('.discount-badge')).toHaveText('25% OFF');
  await expect(recCards.first().locator('.product-original-price')).toBeVisible();
});

test('clicking a recommended card opens its detail page', async ({ page }) => {
  await openFirstProductOfCategory(page, "Men's Suits");

  const section = page.locator('#recommended-section');
  await expect(section).toBeVisible();
  const recCard = section.locator('.recommended-card').first();
  const recName = ((await recCard.locator('.product-name').textContent()) || '').trim();
  expect(recName).toBeTruthy();

  await recCard.locator('.product-name a').click();
  await expect(page).toHaveURL(/product\.html\?id=/);
  await expect(page.locator('.detail-title')).toHaveText(recName);
  // The new detail page recommends others again (not the product just opened).
  const newSection = page.locator('#recommended-section');
  await expect(newSection).toBeVisible();
  const newCount = await newSection.locator('.recommended-card').count();
  expect(newCount).toBeGreaterThanOrEqual(1);
  for (let i = 0; i < newCount; i++) {
    await expect(newSection.locator('.recommended-card').nth(i).locator('.product-name')).not.toHaveText(recName);
  }
});

test('same-category products come first in recommendations', async ({ page }) => {
  const { category } = await openFirstProductOfCategory(page, "Men's Suits");

  const section = page.locator('#recommended-section');
  await expect(section).toBeVisible();
  const recCards = section.locator('.recommended-card');
  const count = await recCards.count();
  expect(count).toBeGreaterThanOrEqual(1);

  // Same-category cards must form a prefix: once a different-category
  // card appears, no same-category card may follow it.
  const tags: string[] = [];
  for (let i = 0; i < count; i++) {
    tags.push(((await recCards.nth(i).locator('.category-tag').textContent()) || '').trim());
  }
  const firstOther = tags.findIndex((t) => t !== category);
  if (firstOther !== -1) {
    expect(tags.slice(firstOther).every((t) => t !== category)).toBe(true);
  }
  // At least one same-category recommendation (the catalogue holds
  // several suits besides the one opened).
  expect(tags[0]).toBe(category);
});

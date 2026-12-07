import { test, expect } from '@playwright/test';
import { openHome } from './helpers';

// Product detail page (Dec 2026): no "Loading..." text anywhere — the
// page opens on a skeleton (image + title + price blocks, same pattern
// as the homepage) and a failed/stalled load offers a small Retry
// button after ~15 s. A live snapshot that really has no such product
// still shows "Product Not Found". Read-only: no product is changed.
// The product id is read from the live catalogue — never hard-coded.

async function firstLiveProductId(page: Parameters<typeof openHome>[0]) {
  await openHome(page);
  const href = await page
    .locator('.product-card a.btn-secondary')
    .first()
    .getAttribute('href');
  expect(href).toBeTruthy();
  const id = new URL(href as string, 'https://example.com').searchParams.get(
    'id',
  );
  expect(id).toBeTruthy();
  return id as string;
}

test('detail page opens on a skeleton, never on loading text', async ({
  page,
}) => {
  const id = await firstLiveProductId(page);
  // Block the Firestore data connection: the product can never render,
  // so the skeleton must stay — deterministically, not a race.
  await page.route('**/firestore.googleapis.com/**', (route) =>
    route.abort(),
  );
  await page.goto('product.html?id=' + encodeURIComponent(id) + '&cb=' + Date.now());
  const container = page.locator('#product-detail-container');
  // Skeleton blocks: image + title + price + description lines.
  await expect(container.locator('.detail-skeleton-img')).toBeVisible();
  await expect(
    container.locator('.detail-skeleton-body .skeleton-card-line'),
  ).toHaveCount(7);
  // No loading text anywhere on the page.
  await expect(page.locator('body')).not.toContainText('Loading');
  // After ~15 s with nothing loaded, a small Retry button appears.
  const retry = page.locator('#product-detail-container button', {
    hasText: 'Retry',
  });
  await expect(retry).toBeVisible({ timeout: 30_000 });
  // Retry reloads the page — the skeleton is back (still blocked).
  await retry.click();
  await expect(container.locator('.detail-skeleton-img')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator('body')).not.toContainText('Loading');
});

test('live detail page renders with no loading text', async ({ page }) => {
  const id = await firstLiveProductId(page);
  await page.goto('product.html?id=' + encodeURIComponent(id) + '&cb=' + Date.now());
  await expect(page.locator('.detail-title')).not.toBeEmpty();
  await expect(page.locator('body')).not.toContainText('Loading');
  // The skeleton is gone once the real product renders.
  await expect(page.locator('.detail-skeleton-img')).toHaveCount(0);
});

test('unknown product id still shows Product Not Found', async ({ page }) => {
  await page.goto(
    'product.html?id=does-not-exist-' + Date.now() + '&cb=' + Date.now(),
  );
  await expect(page.locator('#product-detail-container')).toContainText(
    'Product Not Found',
  );
  await expect(page.locator('body')).not.toContainText('Loading');
});

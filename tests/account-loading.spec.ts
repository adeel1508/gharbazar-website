import { test, expect } from '@playwright/test';

// Account page (Dec 2026): the order-history section opens on skeleton
// order rows, never on "Loading order history..." text — same pattern as
// the Dec 4 homepage and Dec 7 product-page fixes. The page is
// login-gated (signed-out visitors are sent to auth.html), so this
// checks the served HTML directly: no login, no orders, no Firestore
// writes — read-only, like the rest of the suite.
test('account page serves skeleton order rows, never loading text', async ({
  request,
}) => {
  const res = await request.get('account.html?cb=' + Date.now());
  expect(res.ok()).toBeTruthy();
  const html = await res.text();
  // No loading text anywhere in the served page.
  expect(html).not.toContain('Loading');
  // Two skeleton order rows inside the order-history list.
  expect(html).toContain('id="order-history-list"');
  const listHtml = html.split('id="order-history-list"')[1] ?? '';
  const skeletonRows = (listHtml.match(/aria-hidden="true"/g) ?? []).length;
  expect(skeletonRows).toBeGreaterThanOrEqual(2);
  expect(listHtml).toContain('skeleton-card-line');
});

import { expect, test, type Page } from '@playwright/test';

// Open the home page, waiting in THIS browser until the real storefront
// appears.
//
// URL TRAP — read this before changing the goto below: the baseURL is
// https://adeel1508.github.io/gharbazar-website/ (a SUBPATH). A leading
// slash escapes that subpath: page.goto('/') resolves to
// https://adeel1508.github.io/ — the account's Pages root, which has no
// site, so GitHub serves its 404 page ("There isn't a GitHub Pages site
// here.") FOREVER. That was the bug in runs #1–#8: every home test
// failed on the 404 page while the auth/admin/checkout tests (relative
// URLs: 'auth.html', ...) passed every time, and the failures were
// misread as a deploy/edge problem. The fix is a RELATIVE URL:
// 'index.html?cb=<timestamp>' stays under the baseURL subpath. The
// cache-busting query is kept so a stale cached copy can never mask a
// fresh load. If the site is briefly mid-deploy, the loop below retries
// every 30s for up to 10 minutes.
export async function openHome(
  page: Page,
  opts: { waitForLive?: boolean } = {},
) {
  test.setTimeout(12 * 60 * 1000);
  const deadline = Date.now() + 10 * 60 * 1000;
  for (;;) {
    await page.goto('index.html?cb=' + Date.now());
    const body = (await page.textContent('body')) || '';
    if (
      body.includes('Zango') &&
      !body.includes("There isn't a GitHub Pages site here")
    ) {
      break;
    }
    if (Date.now() > deadline) {
      throw new Error(
        'Live site kept serving the GitHub Pages 404 page for 10 minutes',
      );
    }
    await page.waitForTimeout(30000);
  }
  // With no cache and no live data yet, the page opens on skeletons —
  // never on a loading banner (removed Dec 2026) and never on the saved
  // catalogue. A slow/offline test opts out of the live wait with
  // { waitForLive: false } and asserts the skeleton state itself. But a
  // repeat visit renders the last-live cache at once — skeleton hidden,
  // cards already there — so wait for EITHER settled first render
  // (skeleton visible OR cards rendered), not for products specifically.
  if (opts.waitForLive === false) {
    await expect
      .poll(
        async () =>
          (await page.locator('.product-card').count()) > 0 ||
          (await page
            .locator('#grid-skeleton .skeleton-card')
            .first()
            .isVisible()),
        { timeout: 60_000 },
      )
      .toBe(true);
    return;
  }
  // Products load live from Firestore — wait for the grid to fill.
  await expect(page.locator('.product-card').first()).toBeVisible({
    timeout: 60_000,
  });
  // Cards alone no longer prove live data: a repeat visit renders the
  // last-live cache before the live snapshot lands. The live catalogue
  // holds 32 products and any pre-live render holds at most the cached
  // set, so tests that click through to product pages wait for the live
  // snapshot via the card count.
  await expect
    .poll(async () => page.locator('.product-card').count(), {
      timeout: 60_000,
    })
    .toBeGreaterThan(8);
}

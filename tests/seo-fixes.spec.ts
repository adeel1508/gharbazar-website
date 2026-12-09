import { test, expect } from '@playwright/test';
import { openHome } from './helpers';

// SEO fixes (Dec 2026): self-referencing canonicals, noindex on private
// pages, H1s on homepage + auth, cleaned sitemap, per-product Open
// Graph, og:type=product, favicon.ico. Read-only: no logins, no orders,
// no product changes, no Firestore writes.
//
// Served-HTML checks (redirect-proof): account/checkout redirect to
// auth.html when signed out and confirmation.html redirects to
// index.html with no order, and those client-side redirects race a
// browser goto — the goto aborts with ERR_ABORTED even though the page
// rendered fine (seen in CI). Tags are verified in the served HTML
// instead, same pattern as the PWA + account-loading specs.

const SITE = 'https://adeel1508.github.io/gharbazar-website';
const PAGES = [
  'index.html',
  'product.html',
  'account.html',
  'auth.html',
  'checkout.html',
  'confirmation.html',
  'contact.html',
  'returns.html',
  'admin.html',
  'privacy.html',
  'terms.html',
  '404.html',
];

const NOINDEX_PAGES = [
  'admin.html',
  'checkout.html',
  'confirmation.html',
  'auth.html',
  'account.html',
];

const PUBLIC_PAGES = [
  'index.html',
  'product.html',
  'returns.html',
  'contact.html',
  'privacy.html',
  'terms.html',
];

function canonicalFor(page: string): string {
  return page === 'index.html' ? SITE + '/' : SITE + '/' + page;
}

test.describe('SEO fixes', () => {
  test('self-referencing canonical on every page', async ({ request }) => {
    for (const p of PAGES) {
      const res = await request.get(p);
      expect(res.status()).toBe(200);
      const html = await res.text();
      expect(html).toContain(
        `<link rel="canonical" href="${canonicalFor(p)}">`,
      );
      // Exactly one canonical per page.
      expect(html.split('rel="canonical"').length - 1).toBe(1);
    }
  });

  test('noindex on admin and private pages only', async ({ request }) => {
    for (const p of NOINDEX_PAGES) {
      const res = await request.get(p);
      expect(res.status()).toBe(200);
      const html = await res.text();
      expect(html).toContain(
        '<meta name="robots" content="noindex, nofollow">',
      );
    }
    for (const p of PUBLIC_PAGES) {
      const res = await request.get(p);
      expect(res.status()).toBe(200);
      const html = await res.text();
      expect(html).not.toContain('name="robots"');
    }
  });

  test('H1 on homepage and auth page', async ({ request, page }) => {
    for (const [p, h1] of [
      ['index.html', 'Zango — Online Shopping in Pakistan'],
      ['auth.html', 'Login or Sign Up'],
    ] as const) {
      const res = await request.get(p);
      expect(res.status()).toBe(200);
      const html = await res.text();
      expect(html).toContain(`>${h1}</h1>`);
    }
    // Live DOM check on the homepage (no redirects there): the H1
    // renders in the DOM. It is visually hidden by inline style
    // (1px, clipped) so the design is unchanged — asserted via its
    // computed size, not Playwright visibility (a 1px box counts as
    // "visible" to the visibility check).
    await openHome(page, { waitForLive: false });
    const h1 = page.locator('h1').first();
    await expect(h1).toHaveText('Zango — Online Shopping in Pakistan');
    const box = await h1.boundingBox();
    expect(box).not.toBeNull();
    expect((box as { width: number }).width).toBeLessThanOrEqual(1);
  });

  test('sitemap lists only public pages', async ({ request }) => {
    const res = await request.get('sitemap.xml');
    expect(res.status()).toBe(200);
    const xml = await res.text();
    for (const p of ['', 'index.html', 'product.html', 'returns.html',
      'contact.html', 'privacy.html', 'terms.html']) {
      expect(xml).toContain(`<loc>${SITE}/${p}</loc>`);
    }
    for (const p of ['checkout.html', 'confirmation.html', 'auth.html',
      'account.html']) {
      expect(xml).not.toContain(p);
    }
  });

  test('product page is og:type product, favicon serves', async ({
    request,
  }) => {
    const res = await request.get('product.html');
    expect(res.status()).toBe(200);
    const html = await res.text();
    expect(html).toContain('<meta property="og:type" content="product">');

    const ico = await request.get('favicon.ico');
    expect(ico.status()).toBe(200);
    expect(ico.headers()['content-type']).toContain('image');
  });

  test('per-product Open Graph tags update on render', async ({ page }) => {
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

    await page.goto(
      'product.html?id=' + encodeURIComponent(id as string) + '&cb=' + Date.now(),
    );
    const title = page.locator('.detail-title');
    await expect(title).not.toBeEmpty();
    const name = (await title.textContent()) as string;

    const ogTitle = await page.getAttribute(
      'meta[property="og:title"]',
      'content',
    );
    expect(ogTitle).toBe(`${name} - Zango`);
    const ogDesc = await page.getAttribute(
      'meta[property="og:description"]',
      'content',
    );
    expect(ogDesc).toBeTruthy();
    expect((ogDesc as string).length).toBeGreaterThan(10);
    const ogUrl = await page.getAttribute(
      'meta[property="og:url"]',
      'content',
    );
    expect(ogUrl).toBe(
      `${SITE}/product.html?id=${encodeURIComponent(id as string)}`,
    );
    const ogImage = await page.getAttribute(
      'meta[property="og:image"]',
      'content',
    );
    expect(ogImage).toMatch(/^https?:\/\//);
  });
});

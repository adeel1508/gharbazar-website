import { test, expect } from '@playwright/test';

// PWA install support (Dec 2026). Read-only: fetches public files and
// checks the live manifest / service worker. No logins, no orders,
// no product changes, no Firestore writes.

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

test.describe('PWA install support', () => {
  test('manifest is linked and valid', async ({ page, request }) => {
    await page.goto('index.html');
    const href = await page.getAttribute('link[rel="manifest"]', 'href');
    expect(href).toBe('manifest.webmanifest');

    const res = await request.get('manifest.webmanifest');
    expect(res.status()).toBe(200);
    const manifest = await res.json();
    expect(manifest.name).toBe('Zango');
    expect(manifest.short_name).toBe('Zango');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/gharbazar-website/');
    expect(manifest.scope).toBe('/gharbazar-website/');
    expect(manifest.theme_color).toBe('#FFFFFF');
    const sizes = (manifest.icons || []).map((i: any) => i.sizes);
    expect(sizes).toContain('192x192');
    expect(sizes).toContain('512x512');
    expect((manifest.icons || []).some((i: any) => i.purpose === 'maskable')).toBe(true);
  });

  // Served-HTML check (redirect-proof): every page's HTML must carry
  // the PWA tags. account/checkout redirect to auth.html when signed
  // out and confirmation.html redirects to index.html with no order,
  // and those client-side redirects race a browser goto — the goto
  // aborts with ERR_ABORTED even though the page rendered fine
  // (seen in CI). The tags are verified in the served HTML instead,
  // same pattern as the account-loading spec. One live-browser DOM
  // check on index.html (no redirects there) proves the tags render.
  test('manifest, theme-color and apple-touch-icon on all pages', async ({
    page,
    request,
  }) => {
    for (const p of PAGES) {
      const res = await request.get(p);
      expect(res.status()).toBe(200);
      const html = await res.text();
      expect(html).toContain('rel="manifest" href="manifest.webmanifest"');
      expect(html).toContain('name="theme-color" content="#FFFFFF"');
      expect(html).toContain(
        'rel="apple-touch-icon" href="icons/apple-touch-icon.png"',
      );
    }
    await page.goto('index.html');
    await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);
    await expect(
      page.locator('meta[name="theme-color"][content="#FFFFFF"]'),
    ).toHaveCount(1);
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
  });

  test('sw.js and icons return 200', async ({ request }) => {
    for (const u of [
      'sw.js',
      'icons/icon-192.png',
      'icons/icon-512.png',
      'icons/icon-512-maskable.png',
      'icons/apple-touch-icon.png',
    ]) {
      const res = await request.get(u);
      expect(res.status()).toBe(200);
    }
  });

  test('service worker registers on page load', async ({ page }) => {
    await page.goto('index.html');
    await expect
      .poll(
        async () =>
          page.evaluate(() =>
            navigator.serviceWorker.getRegistration().then((r) => !!r),
          ),
        { timeout: 15000 },
      )
      .toBe(true);
    const scope = await page.evaluate(() =>
      navigator.serviceWorker.getRegistration().then((r) => (r ? r.scope : null)),
    );
    expect(scope).toContain('/gharbazar-website/');
  });
});

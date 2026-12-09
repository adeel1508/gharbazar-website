import { test, expect } from '@playwright/test';
import { openHome } from './helpers';

// Zango re-theme (9 Dec 2026): Logo 2 (cart-Z) + navy/orange palette.
// Read-only: fetches public files and checks the live site. No logins,
// no orders, no product changes, no Firestore writes.

test.describe('Zango re-theme — cart-Z logo and navy/orange palette', () => {
  test('new logo assets return 200', async ({ request }) => {
    for (const u of [
      'favicon.ico',
      'images/logo-zango.png',
      'images/og-image.png',
      'icons/icon-192.png',
      'icons/icon-512.png',
      'icons/icon-512-maskable.png',
      'icons/apple-touch-icon.png',
    ]) {
      const res = await request.get(u);
      expect(res.status(), u).toBe(200);
    }
  });

  test('header shows the new logo and navy header on the homepage', async ({
    page,
  }) => {
    await openHome(page);
    const logo = page.locator('.brand-icon img');
    await expect(logo).toHaveAttribute('src', 'images/logo-zango.png');
    await expect(logo).toHaveAttribute('alt', 'Zango logo');
    await expect(logo).toBeVisible();
    const headerBg = await page.evaluate(() => {
      const h = document.querySelector('header');
      return h ? getComputedStyle(h).backgroundImage : '';
    });
    // Navy header gradient (#0F1D38 -> #1B2F52).
    expect(headerBg).toContain('15, 29, 56');
    const logoNatural = await page.evaluate(() => {
      const img = document.querySelector<HTMLImageElement>('.brand-icon img');
      return img ? img.naturalWidth : 0;
    });
    expect(logoNatural).toBeGreaterThan(0);
  });

  test('primary buttons are orange, footer is navy', async ({ page }) => {
    await openHome(page);
    // Products render live from Firestore; the Add buttons are .btn-primary.
    await page.locator('.product-card .btn-primary').first().waitFor({ timeout: 60000 });
    const btnBg = await page.evaluate(() => {
      const b = document.querySelector('.product-card .btn-primary');
      return b ? getComputedStyle(b).backgroundColor : '';
    });
    expect(btnBg).toBe('rgb(253, 109, 56)'); // #FD6D38
    const footerBg = await page.evaluate(() => {
      const f = document.querySelector('footer');
      return f ? getComputedStyle(f).backgroundColor : '';
    });
    expect(footerBg).toBe('rgb(15, 29, 56)'); // #0F1D38
  });

  test('served CSS has the new palette and no old blue', async ({
    request,
  }) => {
    const res = await request.get('css/style.css?v=9');
    expect(res.status()).toBe(200);
    const css = await res.text();
    expect(css).toContain('#FD6D38');
    expect(css).toContain('#0F1D38');
    expect(css).toContain('#E85A24');
    expect(css).not.toContain('#48AFFF');
    expect(css).not.toContain('#1B7FD4');
  });

  test('manifest theme_color is navy', async ({ request }) => {
    const res = await request.get('manifest.webmanifest');
    expect(res.status()).toBe(200);
    const manifest = await res.json();
    expect(manifest.theme_color).toBe('#0F1D38');
  });

  test('homepage og:image is the new logo image', async ({ request }) => {
    const res = await request.get('index.html');
    expect(res.status()).toBe(200);
    const html = await res.text();
    expect(html).toContain(
      'og:image" content="https://adeel1508.github.io/gharbazar-website/images/og-image.png',
    );
  });
});

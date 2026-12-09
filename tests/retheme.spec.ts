import { test, expect } from '@playwright/test';
import { openHome } from './helpers';

// Zango re-theme, light version (9 Dec 2026): Adeel said the navy theme
// was "too dark" — fresh light colors. Header/footer white, primary teal
// #0F766E, orange #FD6D38 only for small accents, Logo 2 (cart-Z) kept.
// Read-only: fetches public files and checks the live site. No logins,
// no orders, no product changes, no Firestore writes.

test.describe('Zango re-theme — fresh light theme (teal/white)', () => {
  test('logo assets return 200 (logo unchanged)', async ({ request }) => {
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

  test('header is white, brand title navy, logo is cart-Z', async ({
    page,
  }) => {
    await openHome(page);
    const logo = page.locator('.brand-icon img');
    await expect(logo).toHaveAttribute('src', 'images/logo-zango.png');
    await expect(logo).toHaveAttribute('alt', 'Zango logo');
    await expect(logo).toBeVisible();
    const headerBg = await page.evaluate(() => {
      const h = document.querySelector('header');
      return h ? getComputedStyle(h).backgroundColor : '';
    });
    expect(headerBg).toBe('rgb(255, 255, 255)'); // white header, not navy
    const titleColor = await page.evaluate(() => {
      const t = document.querySelector('.brand-title');
      return t ? getComputedStyle(t).color : '';
    });
    expect(titleColor).toBe('rgb(15, 29, 56)'); // navy #0F1D38 text
    const logoNatural = await page.evaluate(() => {
      const img = document.querySelector<HTMLImageElement>('.brand-icon img');
      return img ? img.naturalWidth : 0;
    });
    expect(logoNatural).toBeGreaterThan(0);
  });

  test('primary buttons are teal, footer is white', async ({ page }) => {
    await openHome(page);
    // Products render live from Firestore; the Add buttons are .btn-primary.
    await page.locator('.product-card .btn-primary').first().waitFor({ timeout: 60000 });
    const btnBg = await page.evaluate(() => {
      const b = document.querySelector('.product-card .btn-primary');
      return b ? getComputedStyle(b).backgroundColor : '';
    });
    expect(btnBg).toBe('rgb(15, 118, 110)'); // teal #0F766E
    const footerBg = await page.evaluate(() => {
      const f = document.querySelector('footer');
      return f ? getComputedStyle(f).backgroundColor : '';
    });
    expect(footerBg).toBe('rgb(255, 255, 255)'); // white footer, not navy
    const cartBtnBg = await page.evaluate(() => {
      const b = document.querySelector('.cart-btn');
      return b ? getComputedStyle(b).backgroundColor : '';
    });
    expect(cartBtnBg).toBe('rgb(15, 118, 110)'); // teal cart button
  });

  test('served CSS has the light palette and no navy header', async ({
    request,
  }) => {
    const res = await request.get('css/style.css?v=10');
    expect(res.status()).toBe(200);
    const css = await res.text();
    expect(css).toContain('#0F766E'); // teal primary
    expect(css).toContain('#FD6D38'); // orange small accents
    expect(css).toContain('#0F7A4D'); // emerald trust green
    expect(css).not.toContain('#48AFFF');
    expect(css).not.toContain('#1B7FD4');
    expect(css).not.toContain('linear-gradient(180deg,#0F1D38'); // no navy header
  });

  test('manifest theme_color is teal', async ({ request }) => {
    const res = await request.get('manifest.webmanifest');
    expect(res.status()).toBe(200);
    const manifest = await res.json();
    expect(manifest.theme_color).toBe('#0F766E');
  });

  test('homepage og:image is unchanged (cart-Z logo image)', async ({
    request,
  }) => {
    const res = await request.get('index.html');
    expect(res.status()).toBe(200);
    const html = await res.text();
    expect(html).toContain(
      'og:image" content="https://adeel1508.github.io/gharbazar-website/images/og-image.png',
    );
  });
});

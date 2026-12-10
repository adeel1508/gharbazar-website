import { test, expect } from '@playwright/test';
import { openHome } from './helpers';

// Zango re-theme, SAFED BRIGHT version (10 Dec 2026): Adeel picked it
// from a 3-option preview; it replaces the teal light theme (which he
// called dull). Header/footer white, primary vivid bright blue #1B7FD4,
// orange #FD6D38 for purchase CTAs (Add to Cart, Shop Now, Place Order),
// emerald #0F7A4D trust green, hero panel light blue #EAF6FF.
// Logo 2 (cart-Z) kept. Read-only: fetches public files and checks the
// live site. No logins, no orders, no product changes, no Firestore writes.

test.describe('Zango re-theme — Safed Bright (blue/white + orange CTAs)', () => {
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

  test('header is white, brand title navy, subtitle blue, logo is cart-Z', async ({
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
    const subtitleColor = await page.evaluate(() => {
      const t = document.querySelector('.brand-subtitle');
      return t ? getComputedStyle(t).color : '';
    });
    expect(subtitleColor).toBe('rgb(27, 127, 212)'); // vivid blue #1B7FD4
    const searchBg = await page.evaluate(() => {
      const s = document.querySelector('.header-search .search-input');
      return s ? getComputedStyle(s).backgroundColor : '';
    });
    expect(searchBg).toBe('rgb(247, 248, 250)'); // off-white search field
    const logoNatural = await page.evaluate(() => {
      const img = document.querySelector<HTMLImageElement>('.brand-icon img');
      return img ? img.naturalWidth : 0;
    });
    expect(logoNatural).toBeGreaterThan(0);
  });

  test('Add to Cart is orange, cart button is blue, footer is white', async ({
    page,
  }) => {
    await openHome(page);
    // Products render live from Firestore; the Add buttons are
    // .product-card .btn-primary inside .product-footer (orange CTA).
    await page.locator('.product-card .btn-primary').first().waitFor({ timeout: 60000 });
    const addBtnBg = await page.evaluate(() => {
      const b = document.querySelector('.product-card .btn-primary');
      return b ? getComputedStyle(b).backgroundColor : '';
    });
    expect(addBtnBg).toBe('rgb(253, 109, 56)'); // orange #FD6D38
    const footerBg = await page.evaluate(() => {
      const f = document.querySelector('footer');
      return f ? getComputedStyle(f).backgroundColor : '';
    });
    expect(footerBg).toBe('rgb(255, 255, 255)'); // white footer, not navy
    const cartBtnBg = await page.evaluate(() => {
      const b = document.querySelector('.cart-btn');
      return b ? getComputedStyle(b).backgroundColor : '';
    });
    expect(cartBtnBg).toBe('rgb(27, 127, 212)'); // vivid blue #1B7FD4
  });

  test('hero panel is light blue', async ({ page }) => {
    await openHome(page);
    const heroBg = await page.evaluate(() => {
      const el = document.querySelector('.hero-slide-text');
      return el ? getComputedStyle(el).backgroundImage : '';
    });
    // Light-blue gradient #EAF6FF -> #D6EBFF.
    expect(heroBg).toContain('rgb(234, 246, 255)');
    expect(heroBg).toContain('rgb(214, 235, 255)');
  });

  test('served CSS has the Safed Bright palette and no teal', async ({
    request,
  }) => {
    const res = await request.get('css/style.css?v=11');
    expect(res.status()).toBe(200);
    const css = await res.text();
    expect(css).toContain('#1B7FD4'); // vivid bright blue primary
    expect(css).toContain('#FD6D38'); // orange purchase CTAs
    expect(css).toContain('#0F7A4D'); // emerald trust green
    expect(css).toContain('#EAF6FF'); // light-blue hero panel
    expect(css).not.toContain('#0F766E'); // no teal left
    expect(css).not.toContain('#D7F0EC'); // no mint hero left
    expect(css).not.toContain('#48AFFF');
    expect(css).not.toContain('linear-gradient(180deg,#0F1D38'); // no navy header
  });

  test('manifest theme_color is white', async ({ request }) => {
    const res = await request.get('manifest.webmanifest');
    expect(res.status()).toBe(200);
    const manifest = await res.json();
    expect(manifest.theme_color).toBe('#FFFFFF');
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

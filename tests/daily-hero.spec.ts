import { test, expect } from '@playwright/test';
import { openHome } from './helpers';

// Daily hero (Dec 2026) — the same rule as the app's DailyHero.kt:
// highest discount first, then newest, top-10 pool, a 5-product window
// starting at the UTC epoch-day % pool size (wrapping). These checks run
// against the render helpers directly — no live data is changed here.
// (The ?v=11 in the import must match the app.js version the pages
// import — bumped with the loading-experience fix, Dec 2026.)
test('daily hero ranks by discount, then newest, and rotates the window', async ({
  page,
}) => {
  await openHome(page);
  const r = await page.evaluate(async () => {
    const m = await import('./js/app.js?v=11');
    const mk = (
      id: string,
      discountPct: number | null,
      updatedAtMillis: number,
      inStock = true,
      stockQuantity = 20,
    ) => ({
      id,
      name: id,
      pricePkr: 1000,
      category: 'BLANKETS',
      fabric: 'Boski',
      size: '4m',
      shortSpec: '',
      specs: [],
      description: '',
      imageKey: 'suit_boski',
      imageUri: null,
      imageUris: [],
      inStock,
      stockQuantity,
      discountPct,
      updatedAtMillis,
    });
    // 12 products, discounts 50 down to 28: the pool is the top 10.
    const products = Array.from({ length: 12 }, (_, i) =>
      mk(`prod_${1000 + i}`, 50 - i * 2, 1000 + i),
    );
    const tie = m.selectDailyHeroProducts(
      [mk('prod_old', 25, 100), mk('prod_new', 25, 200)],
      0,
    );
    const withOos = m.selectDailyHeroProducts(
      [mk('prod_oos', 90, 1, false, 0), ...products.slice(0, 5)],
      0,
    );
    const allOos = m.selectDailyHeroProducts(
      products.map((p) => ({ ...p, inStock: false, stockQuantity: 0 })),
      0,
    );
    return {
      day0: m.selectDailyHeroProducts(products, 0).map((p: any) => p.id),
      day1: m.selectDailyHeroProducts(products, 1).map((p: any) => p.id),
      day9: m.selectDailyHeroProducts(products, 9).map((p: any) => p.id),
      tie: tie.map((p: any) => p.id),
      withOos: withOos.map((p: any) => p.id),
      allOos: allOos.map((p: any) => p.id),
      updatedAtFromId: m.updatedAtMillisOf({}, 'prod_1796221847531'),
      updatedAtFromTs: m.updatedAtMillisOf(
        { updatedAt: { seconds: 1700, nanoseconds: 500000000 } },
        'prod_1',
      ),
      updatedAtNone: m.updatedAtMillisOf({}, 'blanket_x'),
    };
  });
  // Pool = top 10 by discount (prod_1000..prod_1009); day N starts at N.
  expect(r.day0).toEqual([
    'prod_1000',
    'prod_1001',
    'prod_1002',
    'prod_1003',
    'prod_1004',
  ]);
  expect(r.day1).toEqual([
    'prod_1001',
    'prod_1002',
    'prod_1003',
    'prod_1004',
    'prod_1005',
  ]);
  // Day 9 wraps around the end of the pool.
  expect(r.day9).toEqual([
    'prod_1009',
    'prod_1000',
    'prod_1001',
    'prod_1002',
    'prod_1003',
  ]);
  // Same discount: newest first.
  expect(r.tie).toEqual(['prod_new', 'prod_old']);
  // Out-of-stock skipped when in-stock exists (even at 90% off).
  expect(r.withOos).not.toContain('prod_oos');
  expect(r.withOos).toEqual([
    'prod_1000',
    'prod_1001',
    'prod_1002',
    'prod_1003',
    'prod_1004',
  ]);
  // All out of stock: falls back to all products.
  expect(r.allOos).toEqual([
    'prod_1000',
    'prod_1001',
    'prod_1002',
    'prod_1003',
    'prod_1004',
  ]);
  // updatedAt: doc-id fallback, Timestamp form, unknown -> 0.
  expect(r.updatedAtFromId).toBe(1796221847531);
  expect(r.updatedAtFromTs).toBe(1700500);
  expect(r.updatedAtNone).toBe(0);
});

test('product cache round-trips and expires after 7 days', async ({
  page,
}) => {
  await openHome(page);
  const r = await page.evaluate(async () => {
    const mod = await import('./js/app.js?v=11');
    const products = [{ id: 'prod_1', name: 'Cached', pricePkr: 1000 }];
    mod.writeProductsCache(products);
    const fresh = mod.readProductsCache();
    // Fake an 8-day-old cache by rewriting the stored payload.
    const raw = JSON.parse(
      localStorage.getItem('zango-products-cache') || '{}',
    );
    raw.savedAt = Date.now() - 8 * 24 * 60 * 60 * 1000;
    localStorage.setItem('zango-products-cache', JSON.stringify(raw));
    const stale = mod.readProductsCache();
    localStorage.setItem('zango-products-cache', 'not-json{{{');
    const broken = mod.readProductsCache();
    localStorage.removeItem('zango-products-cache');
    return {
      fresh: fresh ? fresh.map((p: any) => p.id) : null,
      stale,
      broken,
    };
  });
  expect(r.fresh).toEqual(['prod_1']);
  expect(r.stale).toBeNull();
  expect(r.broken).toBeNull();
});

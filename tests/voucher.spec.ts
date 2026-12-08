import { test, expect } from '@playwright/test';
import { openHome } from './helpers';

// Voucher codes (Dec 2026): Firestore `vouchers` collection, doc id =
// the code itself. Checkout validates a code against the live doc and
// discounts the product subtotal only; admin creates/toggles/deletes
// codes. Read-only: no voucher is created or deleted here, and no
// order is placed. The only live Firestore touch is a get() of a
// nonsense code (public get, allowed by the rules) to prove the
// not-found path against the real backend.

// Pure math/validation run against the SHIPPED js/voucher-math.js
// module, imported in the live page context like discount.spec.ts
// does with js/app.js.
test('voucher math: percent rounds, fixed caps at subtotal', async ({
  page,
}) => {
  await openHome(page);
  const r = await page.evaluate(async () => {
    const m = await import('./js/voucher-math.js');
    return {
      pct10: m.computeVoucherDiscount(10000, { discountType: 'percent', discountValue: 10 }),
      pctRound: m.computeVoucherDiscount(1999, { discountType: 'percent', discountValue: 10 }),
      fixed: m.computeVoucherDiscount(10000, { discountType: 'fixed', discountValue: 500 }),
      fixedCap: m.computeVoucherDiscount(300, { discountType: 'fixed', discountValue: 500 }),
      zero: m.computeVoucherDiscount(0, { discountType: 'percent', discountValue: 10 }),
      badType: m.computeVoucherDiscount(10000, { discountType: 'bogus', discountValue: 10 }),
      none: m.computeVoucherDiscount(10000, null),
      norm: m.normalizeVoucherCode('  welcome10 '),
      labelPct: m.describeVoucher({ discountType: 'percent', discountValue: 10 }),
      labelFixed: m.describeVoucher({ discountType: 'fixed', discountValue: 500 }),
    };
  });
  expect(r.pct10).toBe(1000);
  expect(r.pctRound).toBe(200);
  expect(r.fixed).toBe(500);
  expect(r.fixedCap).toBe(300);
  expect(r.zero).toBe(0);
  expect(r.badType).toBe(0);
  expect(r.none).toBe(0);
  expect(r.norm).toBe('WELCOME10');
  expect(r.labelPct).toBe('10% OFF');
  expect(r.labelFixed).toBe('Rs 500 OFF');
});

test('voucher validation: inactive, expired, min order, max uses', async ({
  page,
}) => {
  await openHome(page);
  const r = await page.evaluate(async () => {
    const m = await import('./js/voucher-math.js');
    const now = Date.parse('2026-12-08T12:00:00Z');
    const base = { discountType: 'percent', discountValue: 10, active: true, usedCount: 0 };
    return {
      ok: m.validateVoucher(base, 5000, now),
      missing: m.validateVoucher(null, 5000, now),
      inactive: m.validateVoucher({ ...base, active: false }, 5000, now),
      expired: m.validateVoucher({ ...base, expiresAt: now - 1000 }, 5000, now),
      future: m.validateVoucher({ ...base, expiresAt: now + 3600000 }, 5000, now),
      minFail: m.validateVoucher({ ...base, minOrderRs: 5000 }, 4999, now),
      minOk: m.validateVoucher({ ...base, minOrderRs: 5000 }, 5000, now),
      maxFail: m.validateVoucher({ ...base, maxUses: 2, usedCount: 2 }, 5000, now),
      maxOk: m.validateVoucher({ ...base, maxUses: 2, usedCount: 1 }, 5000, now),
      unlimited: m.validateVoucher({ ...base, maxUses: null, usedCount: 999 }, 5000, now),
      msgNotFound: m.voucherErrorMessage('not_found'),
      msgExpired: m.voucherErrorMessage('expired'),
    };
  });
  expect(r.ok).toEqual({ ok: true });
  expect(r.missing).toEqual({ ok: false, reason: 'not_found' });
  expect(r.inactive).toEqual({ ok: false, reason: 'inactive' });
  expect(r.expired).toEqual({ ok: false, reason: 'expired' });
  expect(r.future).toEqual({ ok: true });
  expect(r.minFail).toEqual({ ok: false, reason: 'min_order' });
  expect(r.minOk).toEqual({ ok: true });
  expect(r.maxFail).toEqual({ ok: false, reason: 'max_uses' });
  expect(r.maxOk).toEqual({ ok: true });
  expect(r.unlimited).toEqual({ ok: true });
  // Errors name the problem and say the order can still be placed.
  expect(r.msgNotFound).toMatch(/doesn't exist/);
  expect(r.msgNotFound).toMatch(/without a voucher/);
  expect(r.msgExpired).toMatch(/expired/);
});

// Live read-only check: an unknown code against the real Firestore
// backend returns not_found (public get per firestore.rules) — no
// voucher is created, no write happens.
test('unknown voucher code validates as not found (live Firestore get)', async ({
  page,
}) => {
  await openHome(page);
  const r = await page.evaluate(async () => {
    const m = await import('./js/vouchers.js?v=2');
    return await m.validateVoucherCode('ZZZZ-NOPE-123', 5000);
  });
  expect(r.ok).toBe(false);
  expect(r.reason).toBe('not_found');
  expect(r.discountRs).toBe(0);
  expect(r.message).toMatch(/doesn't exist/);
});

// Checkout is login-gated, so the voucher UI is checked in the served
// HTML (no login, no order) — the same pattern as the account-loading
// spec for login-gated pages.
test('checkout serves the voucher code input, Apply button and discount rows', async ({
  page,
}) => {
  const res = await page.request.get('checkout.html?cb=' + Date.now());
  expect(res.ok()).toBe(true);
  const html = await res.text();
  expect(html).toContain('id="voucher-code"');
  expect(html).toContain('id="voucher-apply-btn"');
  expect(html).toContain('id="voucher-message"');
  expect(html).toContain('id="voucher-applied"');
  expect(html).toContain('id="voucher-remove-btn"');
  expect(html).toContain('id="voucher-subtotal-row"');
  expect(html).toContain('id="voucher-discount-row"');
  expect(html).toContain('id="checkout-total-price"');
  // Checkout still requires login (redirect to auth when signed out).
  expect(html).toContain('auth.html?redirect=checkout.html');
});

test('admin serves the Voucher Codes tab, section and create form', async ({
  page,
}) => {
  const res = await page.request.get('admin.html?cb=' + Date.now());
  expect(res.ok()).toBe(true);
  const html = await res.text();
  expect(html).toContain('id="tab-vouchers-btn"');
  expect(html).toContain('id="section-vouchers"');
  expect(html).toContain('id="voucher-add-form"');
  expect(html).toContain('id="voucher-new-code"');
  expect(html).toContain('id="voucher-new-type"');
  expect(html).toContain('id="voucher-new-value"');
  expect(html).toContain('id="voucher-new-min-order"');
  expect(html).toContain('id="voucher-new-expiry"');
  expect(html).toContain('id="voucher-new-max-uses"');
  expect(html).toContain('id="voucher-new-active"');
  expect(html).toContain('id="admin-vouchers-list"');
  expect(html).toContain('id="voucher-delete-confirm-modal"');
});

// The admin form markup is in the DOM even before admin login (the
// dashboard is hidden, not absent) — read-only check of the fields
// and their defaults, mirroring the discount.spec.ts admin-form test.
test('admin voucher form has type/value/min/expiry/max-uses fields, active on', async ({
  page,
}) => {
  await page.goto('admin.html?cb=' + Date.now());
  await expect(page.locator('#tab-vouchers-btn')).toHaveCount(1);
  await expect(page.locator('#voucher-new-code')).toHaveCount(1);
  await expect(page.locator('#voucher-new-type')).toHaveCount(1);
  await expect(page.locator('#voucher-new-value')).toHaveCount(1);
  await expect(page.locator('#voucher-new-min-order')).toHaveCount(1);
  await expect(page.locator('#voucher-new-expiry')).toHaveCount(1);
  await expect(page.locator('#voucher-new-max-uses')).toHaveCount(1);
  await expect(page.locator('#voucher-new-active')).toHaveCount(1);
  const form = await page.evaluate(() => {
    const type = document.getElementById('voucher-new-type') as HTMLSelectElement;
    const active = document.getElementById('voucher-new-active') as HTMLInputElement;
    return {
      typeOptions: Array.from(type.options).map(o => o.value),
      activeChecked: active.checked,
      codeRequired: (document.getElementById('voucher-new-code') as HTMLInputElement).required,
      valueRequired: (document.getElementById('voucher-new-value') as HTMLInputElement).required,
    };
  });
  expect(form.typeOptions).toEqual(['percent', 'fixed']);
  expect(form.activeChecked).toBe(true);
  expect(form.codeRequired).toBe(true);
  expect(form.valueRequired).toBe(true);
});

// Confirmation page (Dec 2026 voucher fix): it renders from the
// localStorage `gharbazar_last_order` copy — no login, no order is
// placed here. The order is seeded with addInitScript before the
// page loads, so the redirect-to-index guard never fires.

// The GB-670215 shape that caught the bug: subtotal Rs 10,999,
// TEST10 10% off (Rs 1,100), discounted total Rs 9,899.
test('confirmation renders voucher subtotal, discount and discounted total', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'gharbazar_last_order',
      JSON.stringify({
        orderNumber: 'GB-670215',
        customerName: 'Test Customer',
        phoneNumber: '03000000000',
        deliveryAddress: 'Test Street',
        city: 'Lahore',
        totalPkr: 9899,
        subtotalPkr: 10999,
        voucherCode: 'TEST10',
        discountRs: 1100,
      }),
    );
  });
  await page.goto('confirmation.html?cb=' + Date.now());
  await expect(page.locator('#conf-subtotal-row')).toBeVisible();
  await expect(page.locator('#conf-subtotal')).toHaveText('Rs 10,999');
  await expect(page.locator('#conf-discount-row')).toBeVisible();
  await expect(page.locator('#conf-voucher-code')).toHaveText('TEST10');
  await expect(page.locator('#conf-discount')).toHaveText('− Rs 1,100');
  await expect(page.locator('#conf-total')).toHaveText('Rs 9,899');
  await expect(page.locator('#conf-voucher-warning')).toBeHidden();
});

// Failed voucher apply (transaction failed after retry): the order
// went at full price with voucherAttempted recorded — the page must
// warn the customer plainly and show NO discount lines.
test('confirmation warns when a voucher could not be applied', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'gharbazar_last_order',
      JSON.stringify({
        orderNumber: 'GB-670216',
        customerName: 'Test Customer',
        phoneNumber: '03000000000',
        deliveryAddress: 'Test Street',
        city: 'Lahore',
        totalPkr: 10999,
        voucherAttempted: 'TEST10',
        voucherApplyError: 'permission-denied',
      }),
    );
  });
  await page.goto('confirmation.html?cb=' + Date.now());
  await expect(page.locator('#conf-subtotal-row')).toBeHidden();
  await expect(page.locator('#conf-discount-row')).toBeHidden();
  await expect(page.locator('#conf-total')).toHaveText('Rs 10,999');
  const warn = page.locator('#conf-voucher-warning');
  await expect(warn).toBeVisible();
  await expect(warn).toContainText('TEST10');
  await expect(warn).toContainText('could not be applied');
  await expect(warn).toContainText('refund');
});

// Checkout passes the applied voucher code into placeOrder (static
// check — the page itself is login-gated, so no order is placed).
test('checkout passes voucherCode into placeOrder', async ({ page }) => {
  const res = await page.request.get('checkout.html?cb=' + Date.now());
  expect(res.ok()).toBe(true);
  const html = await res.text();
  expect(html).toContain(
    'voucherCode: appliedVoucher ? appliedVoucher.code : undefined',
  );
});

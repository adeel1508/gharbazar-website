// Unit tests for js/voucher-math.js (pure functions, no Firebase/DOM).
// Run: node --test scripts/voucher-math.test.mjs
// Kept in scripts/ (not tests/) so the Playwright runner never picks
// it up. No live Firestore access — nothing is created or deleted.
import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeVoucherCode,
  computeVoucherDiscount,
  validateVoucher,
  voucherErrorMessage,
  voucherExpiryMillis,
  describeVoucher,
} from "../js/voucher-math.js";

const NOW = Date.parse("2026-12-08T12:00:00Z");
const pct10 = { discountType: "percent", discountValue: 10, active: true, usedCount: 0 };
const fixed500 = { discountType: "fixed", discountValue: 500, active: true, usedCount: 0 };

test("normalizeVoucherCode trims and uppercases", () => {
  assert.equal(normalizeVoucherCode("  welcome10 "), "WELCOME10");
  assert.equal(normalizeVoucherCode(""), "");
  assert.equal(normalizeVoucherCode(null), "");
});

test("percent discount rounds to the nearest rupee", () => {
  assert.equal(computeVoucherDiscount(10000, pct10), 1000);
  assert.equal(computeVoucherDiscount(1999, pct10), 200); // 199.9 -> 200
  assert.equal(computeVoucherDiscount(1949, { ...pct10, discountValue: 25 }), 487); // 487.25 -> 487
});

test("fixed discount is capped at the subtotal, total never negative", () => {
  assert.equal(computeVoucherDiscount(10000, fixed500), 500);
  assert.equal(computeVoucherDiscount(300, fixed500), 300);
  assert.equal(computeVoucherDiscount(0, fixed500), 0);
});

test("discount is 0 for bad voucher data", () => {
  assert.equal(computeVoucherDiscount(10000, null), 0);
  assert.equal(computeVoucherDiscount(10000, { discountType: "percent", discountValue: 0 }), 0);
  assert.equal(computeVoucherDiscount(10000, { discountType: "percent", discountValue: -5 }), 0);
  assert.equal(computeVoucherDiscount(10000, { discountType: "bogus", discountValue: 10 }), 0);
  assert.equal(computeVoucherDiscount(-100, pct10), 0);
});

test("validateVoucher accepts a good voucher", () => {
  assert.deepEqual(validateVoucher(pct10, 5000, NOW), { ok: true });
  // active missing means active (admin always writes it, but be lenient)
  assert.deepEqual(validateVoucher({ ...pct10, active: undefined }, 5000, NOW), { ok: true });
});

test("validateVoucher rejects missing / inactive vouchers", () => {
  assert.deepEqual(validateVoucher(null, 5000, NOW), { ok: false, reason: "not_found" });
  assert.deepEqual(validateVoucher({ ...pct10, active: false }, 5000, NOW), { ok: false, reason: "inactive" });
});

test("validateVoucher rejects expired vouchers (Timestamp + millis forms)", () => {
  const expiredTs = { ...pct10, expiresAt: { seconds: Math.floor(NOW / 1000) - 60, nanoseconds: 0 } };
  assert.deepEqual(validateVoucher(expiredTs, 5000, NOW), { ok: false, reason: "expired" });
  const expiredMs = { ...pct10, expiresAt: NOW - 1 };
  assert.deepEqual(validateVoucher(expiredMs, 5000, NOW), { ok: false, reason: "expired" });
  const future = { ...pct10, expiresAt: { seconds: Math.floor(NOW / 1000) + 3600, nanoseconds: 0 } };
  assert.deepEqual(validateVoucher(future, 5000, NOW), { ok: true });
  assert.deepEqual(validateVoucher({ ...pct10, expiresAt: null }, 5000, NOW), { ok: true });
});

test("validateVoucher enforces min order", () => {
  const v = { ...pct10, minOrderRs: 5000 };
  assert.deepEqual(validateVoucher(v, 4999, NOW), { ok: false, reason: "min_order" });
  assert.deepEqual(validateVoucher(v, 5000, NOW), { ok: true });
});

test("validateVoucher enforces max uses; null means unlimited", () => {
  const capped = { ...pct10, maxUses: 2, usedCount: 2 };
  assert.deepEqual(validateVoucher(capped, 5000, NOW), { ok: false, reason: "max_uses" });
  assert.deepEqual(validateVoucher({ ...capped, usedCount: 1 }, 5000, NOW), { ok: true });
  assert.deepEqual(validateVoucher({ ...pct10, maxUses: null, usedCount: 999 }, 5000, NOW), { ok: true });
});

test("voucherErrorMessage names the problem and never blocks the order", () => {
  for (const reason of ["not_found", "inactive", "expired", "min_order", "max_uses", "other"]) {
    const msg = voucherErrorMessage(reason, { minOrderRs: 5000 });
    assert.ok(msg.length > 10, reason);
    assert.match(msg, /order/i, reason);
  }
  assert.match(voucherErrorMessage("min_order", { minOrderRs: 5000 }), /5,000/);
});

test("voucherExpiryMillis reads every stored form", () => {
  assert.equal(voucherExpiryMillis({ expiresAt: null }), null);
  assert.equal(voucherExpiryMillis({}), null);
  assert.equal(voucherExpiryMillis({ expiresAt: { seconds: 1000, nanoseconds: 500000000 } }), 1000500);
  assert.equal(voucherExpiryMillis({ expiresAt: 123456789 }), 123456789);
  assert.equal(voucherExpiryMillis({ expiresAt: new Date(123456789) }), 123456789);
});

test("describeVoucher labels percent and fixed codes", () => {
  assert.equal(describeVoucher(pct10), "10% OFF");
  assert.equal(describeVoucher(fixed500), "Rs 500 OFF");
  assert.equal(describeVoucher(null), "");
});

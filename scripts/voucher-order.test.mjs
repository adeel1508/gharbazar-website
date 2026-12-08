// Unit tests for voucherOrderFields() in js/voucher-math.js — the
// pure helper placeOrder() uses to attach voucher fields to the order
// payload. Run: node --test scripts/voucher-order.test.mjs
// Kept in scripts/ (not tests/) so the Playwright runner never picks
// it up. No live Firestore access — nothing is created or deleted.
import test from "node:test";
import assert from "node:assert/strict";
import { voucherOrderFields } from "../js/voucher-math.js";

// Live case that caught the bug (8 Dec 2026): order GB-670215,
// subtotal Rs 10,999, voucher TEST10 (10% off) — the order went at
// full price with no voucher fields at all.
const SUBTOTAL = 10999;
const DISCOUNT = 1100; // 10% of 10,999 = 1,099.9 -> 1,100

test("applied voucher: payload carries voucherCode, discountRs, subtotalPkr", () => {
  const fields = voucherOrderFields({
    subtotal: SUBTOTAL,
    voucherCode: "TEST10",
    discountRs: DISCOUNT,
  });
  assert.deepEqual(fields, {
    voucherCode: "TEST10",
    discountRs: DISCOUNT,
    subtotalPkr: SUBTOTAL,
  });
  // The order total is the discounted total.
  const totalPkr = Math.max(0, SUBTOTAL - fields.discountRs);
  assert.equal(totalPkr, 9899);
});

test("no voucher: payload carries no voucher fields", () => {
  assert.deepEqual(voucherOrderFields({ subtotal: SUBTOTAL }), {});
  assert.deepEqual(
    voucherOrderFields({ subtotal: SUBTOTAL, voucherCode: "", discountRs: 0 }),
    {}
  );
  assert.deepEqual(voucherOrderFields(null), {});
});

test("genuinely unusable voucher (expired/maxed/not found): no fields, full price", () => {
  // placeOrder() only calls the helper with voucherAttempted set for
  // non-voucher errors; a "voucher:<reason>" failure leaves both
  // voucherCode and voucherAttempted empty, so nothing is recorded.
  const fields = voucherOrderFields({ subtotal: SUBTOTAL });
  assert.deepEqual(fields, {});
  assert.equal("voucherCode" in fields, false);
  assert.equal("voucherAttempted" in fields, false);
});

test("failed transaction after retry: voucherAttempted + voucherApplyError, full-price total, no discount fields", () => {
  const fields = voucherOrderFields({
    subtotal: SUBTOTAL,
    voucherAttempted: "TEST10",
    voucherApplyError: "permission-denied",
  });
  assert.deepEqual(fields, {
    voucherAttempted: "TEST10",
    voucherApplyError: "permission-denied",
  });
  // The discount was NOT applied: no voucherCode, no discountRs, no
  // subtotalPkr on the order — the total stays the full subtotal.
  assert.equal("voucherCode" in fields, false);
  assert.equal("discountRs" in fields, false);
  assert.equal("subtotalPkr" in fields, false);
  assert.equal(Math.max(0, SUBTOTAL), 10999);
});

test("failed transaction without an error message still records the attempt", () => {
  assert.deepEqual(
    voucherOrderFields({ subtotal: SUBTOTAL, voucherAttempted: "TEST10" }),
    { voucherAttempted: "TEST10" }
  );
});

test("amounts are rounded to whole rupees and never negative", () => {
  const fields = voucherOrderFields({
    subtotal: 10999.4,
    voucherCode: "TEST10",
    discountRs: 1099.6,
  });
  assert.equal(fields.subtotalPkr, 10999);
  assert.equal(fields.discountRs, 1100);
  assert.deepEqual(
    voucherOrderFields({ subtotal: -5, voucherCode: "TEST10", discountRs: -10 }),
    { voucherCode: "TEST10", discountRs: 0, subtotalPkr: 0 }
  );
});

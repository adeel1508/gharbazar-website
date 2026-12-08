/* Zango voucher codes — pure discount math + validation (Dec 2026).
   No imports, no DOM, no Firebase: this file is safe to unit-test in
   Node (scripts/voucher-math.test.mjs) and is shared by js/vouchers.js
   (live Firestore) and the checkout/admin pages.

   Voucher document fields (collection `vouchers`, doc id = code):
     discountType: "percent" | "fixed"
     discountValue: number (% or Rs)
     minOrderRs: optional, 0 = none
     expiresAt: optional Firestore Timestamp (or Date / millis / null)
     maxUses: optional, null = unlimited
     usedCount: number, starts 0
     active: boolean
     createdAt: timestamp

   Discount applies to the product subtotal only — delivery is free, so
   there is nothing else to discount. The discount never exceeds the
   subtotal and the total never goes negative. */

export function normalizeVoucherCode(code) {
  return String(code == null ? "" : code).trim().toUpperCase();
}

/** Expiry as epoch millis, or null when the voucher never expires.
    Accepts a Firestore Timestamp ({toMillis} / {seconds}), a Date, a
    millis number, or an ISO string — admin writes a Timestamp, the
    checkout reads whatever Firestore returns. */
export function voucherExpiryMillis(voucher) {
  const e = voucher ? voucher.expiresAt : null;
  if (e == null || e === "") return null;
  if (typeof e.toMillis === "function") {
    const m = e.toMillis();
    return Number.isFinite(m) ? m : null;
  }
  if (typeof e.seconds === "number") {
    return e.seconds * 1000 + Math.floor((e.nanoseconds || 0) / 1e6);
  }
  if (e instanceof Date) return e.getTime();
  if (typeof e === "number") return Number.isFinite(e) ? e : null;
  if (typeof e === "string") {
    const t = Date.parse(e);
    return Number.isFinite(t) ? t : null;
  }
  return null;
}

/** Discount in whole Rs for a subtotal. Percent rounds to the nearest
    rupee; fixed is capped at the subtotal. Never negative, never more
    than the subtotal. */
export function computeVoucherDiscount(subtotal, voucher) {
  const sub = Math.max(0, Math.round(Number(subtotal) || 0));
  if (!voucher || sub <= 0) return 0;
  const value = Number(voucher.discountValue);
  if (!Number.isFinite(value) || value <= 0) return 0;
  let discount = 0;
  if (voucher.discountType === "percent") {
    discount = Math.round((sub * value) / 100);
  } else if (voucher.discountType === "fixed") {
    discount = Math.min(Math.round(value), sub);
  } else {
    return 0;
  }
  return Math.max(0, Math.min(discount, sub));
}

/** Validate a voucher document against a subtotal. Returns
    { ok: true } or { ok: false, reason } where reason is one of
    "not_found" | "inactive" | "expired" | "min_order" | "max_uses".
    `nowMs` defaults to Date.now() (tests pass a fixed clock). */
export function validateVoucher(voucher, subtotal, nowMs) {
  if (!voucher) return { ok: false, reason: "not_found" };
  if (voucher.active === false) return { ok: false, reason: "inactive" };
  const now = nowMs === undefined ? Date.now() : nowMs;
  const expiry = voucherExpiryMillis(voucher);
  if (expiry !== null && now > expiry) return { ok: false, reason: "expired" };
  const minOrder = Number(voucher.minOrderRs) || 0;
  if (Number(subtotal) < minOrder) return { ok: false, reason: "min_order" };
  if (voucher.maxUses != null && voucher.maxUses !== "") {
    const max = Number(voucher.maxUses);
    const used = Number(voucher.usedCount) || 0;
    if (Number.isFinite(max) && used >= max) return { ok: false, reason: "max_uses" };
  }
  return { ok: true };
}

/** Customer-facing message for a validation failure. Bad/expired codes
    never block the order — the customer can still order without one. */
export function voucherErrorMessage(reason, voucher) {
  switch (reason) {
    case "not_found":
      return "This voucher code doesn't exist. Check the code and try again — or place your order without a voucher.";
    case "inactive":
      return "This voucher code is no longer active. You can still place your order without it.";
    case "expired":
      return "This voucher code has expired. You can still place your order without it.";
    case "min_order": {
      const min = Number(voucher && voucher.minOrderRs) || 0;
      return "This voucher needs a minimum order of Rs " + min.toLocaleString("en-US") + ". Add more to your cart or place your order without it.";
    }
    case "max_uses":
      return "This voucher has already been used the maximum number of times. You can still place your order without it.";
    default:
      return "This voucher code can't be applied. You can still place your order without it.";
  }
}

/** Short label for a voucher, e.g. "10% OFF" or "Rs 500 OFF". */
export function describeVoucher(voucher) {
  if (!voucher) return "";
  const value = Number(voucher.discountValue);
  if (!Number.isFinite(value) || value <= 0) return "";
  if (voucher.discountType === "percent") return Math.round(value) + "% OFF";
  if (voucher.discountType === "fixed") return "Rs " + Math.round(value).toLocaleString("en-US") + " OFF";
  return "";
}

/** Order-payload voucher fields (Dec 2026, voucher bug fix): given the
    subtotal and the voucher outcome of placeOrder(), returns ONLY the
    voucher fields to attach to the order doc (and its localStorage
    copy) — nothing else. Success: voucherCode + discountRs +
    subtotalPkr; the total is the discounted total. Genuinely unusable
    voucher (expired / maxed / not found): no fields at all — the
    order goes at full price. Transaction failed for another reason
    (permission / network / transient) after a retry: voucherAttempted
    + voucherApplyError, so the confirmation page can warn the
    customer and support can refund the discount; voucherCode and
    discountRs are NOT set — the discount was not applied. */
export function voucherOrderFields(outcome) {
  const o = outcome || {};
  const subtotal = Math.max(0, Math.round(Number(o.subtotal) || 0));
  if (o.voucherCode) {
    return {
      voucherCode: String(o.voucherCode),
      discountRs: Math.max(0, Math.round(Number(o.discountRs) || 0)),
      subtotalPkr: subtotal
    };
  }
  if (o.voucherAttempted) {
    const fields = { voucherAttempted: String(o.voucherAttempted) };
    if (o.voucherApplyError) fields.voucherApplyError = String(o.voucherApplyError);
    return fields;
  }
  return {};
}

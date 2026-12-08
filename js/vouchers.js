/* Zango voucher codes — Firestore layer (Dec 2026).
   Collection `vouchers`, document ID = the code itself (UPPERCASE,
   e.g. WELCOME10). Pure math/validation lives in js/voucher-math.js;
   this file only talks to Firestore.

   Firestore is initialised here independently of js/app.js (which does
   not export its db handle): getApp() is reused when the app already
   exists, so this never double-initialises — the same pattern as
   js/reviews.js. The Firebase web config below is the same public
   client config already shipped in js/app.js — it is not a secret key.

   Rules (firestore.rules): anyone who knows a code may GET that one
   document (checkout validation); only the admin may list, create
   or delete vouchers; updates are admin-only EXCEPT the usedCount +1
   increment a customer makes when their order applies the voucher
   (isVoucherUseIncrement — nothing else may change, only while the
   voucher is active, unexpired and under its use limit). */

import { initializeApp, getApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getFirestore, collection, getDocs, getDoc, setDoc, deleteDoc, doc, runTransaction, serverTimestamp, Timestamp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { normalizeVoucherCode, computeVoucherDiscount, validateVoucher, voucherErrorMessage, describeVoucher } from "./voucher-math.js";

export { normalizeVoucherCode, computeVoucherDiscount, validateVoucher, voucherErrorMessage, describeVoucher };

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDhACx9RMzpI34qaXm7T_TfDos-crWycZA",
  authDomain: "gharbazar-d8f79.firebaseapp.com",
  projectId: "gharbazar-d8f79",
  storageBucket: "gharbazar-d8f79.firebasestorage.app",
  messagingSenderId: "374383787334"
};

let _db = null;
export function getDb() {
  if (_db) return _db;
  let app;
  try {
    app = getApp();
  } catch (e) {
    app = initializeApp(FIREBASE_CONFIG);
  }
  _db = getFirestore(app);
  return _db;
}

/** Fetch one voucher by code (public get — the code itself is the id).
    Returns { code, ...fields } or null when it does not exist. */
export async function fetchVoucher(code) {
  const id = normalizeVoucherCode(code);
  if (!id) return null;
  const snap = await getDoc(doc(getDb(), "vouchers", id));
  if (!snap.exists()) return null;
  return { code: snap.id, ...snap.data() };
}

/** Validate a code against a subtotal (checkout "Apply" step).
    Returns { ok, voucher, discountRs, reason, message }. Never throws
    for a bad code — only for a Firestore/network failure, which the
    caller treats as "try again later, order without voucher". */
export async function validateVoucherCode(code, subtotal) {
  const voucher = await fetchVoucher(code);
  const check = validateVoucher(voucher, subtotal);
  if (!check.ok) {
    return { ok: false, voucher, discountRs: 0, reason: check.reason, message: voucherErrorMessage(check.reason, voucher) };
  }
  return { ok: true, voucher, discountRs: computeVoucherDiscount(subtotal, voucher), reason: null, message: null };
}

/** Apply a voucher to an order: re-validates inside a Firestore
    transaction and increments usedCount by 1, so two simultaneous
    orders cannot both use the last remaining use. Returns
    { code, discountRs }. Throws Error("voucher:<reason>") when the
    voucher is no longer usable — the caller (placeOrder) then places
    the order at full price instead of blocking it. */
export async function applyVoucherToOrder(code, subtotal) {
  const id = normalizeVoucherCode(code);
  if (!id) throw new Error("voucher:not_found");
  const db = getDb();
  return await runTransaction(db, async (tx) => {
    const ref = doc(db, "vouchers", id);
    const snap = await tx.get(ref);
    const voucher = snap.exists() ? { code: snap.id, ...snap.data() } : null;
    const check = validateVoucher(voucher, subtotal);
    if (!check.ok) throw new Error("voucher:" + check.reason);
    tx.update(ref, { usedCount: (Number(voucher.usedCount) || 0) + 1 });
    return { code: id, discountRs: computeVoucherDiscount(subtotal, voucher) };
  });
}

/* ---------- Admin helpers (used by admin.html) ---------- */

/** All vouchers, newest first — admin only (list is admin-only in the rules). */
export async function adminGetVouchers() {
  const snap = await getDocs(collection(getDb(), "vouchers"));
  const list = snap.docs.map(d => ({ code: d.id, ...d.data() }));
  list.sort((a, b) => {
    const ta = a.createdAt && a.createdAt.seconds ? a.createdAt.seconds : 0;
    const tb = b.createdAt && b.createdAt.seconds ? b.createdAt.seconds : 0;
    return tb - ta || String(a.code).localeCompare(String(b.code));
  });
  return list;
}

/** Create a voucher. The code is the document id (uppercased).
    `fields`: { code, discountType, discountValue, minOrderRs,
    expiresAt (Date | null), maxUses, active }. usedCount starts at 0
    and is never reset by an edit — to re-issue a code, delete it and
    create it again. Throws when the code already exists. */
export async function adminCreateVoucher(fields) {
  const code = normalizeVoucherCode(fields.code);
  if (!code) throw new Error("Voucher code is required.");
  const ref = doc(getDb(), "vouchers", code);
  const existing = await getDoc(ref);
  if (existing.exists()) throw new Error("A voucher with code " + code + " already exists.");
  await setDoc(ref, {
    discountType: fields.discountType === "fixed" ? "fixed" : "percent",
    discountValue: Number(fields.discountValue),
    minOrderRs: Number(fields.minOrderRs) || 0,
    expiresAt: fields.expiresAt instanceof Date ? Timestamp.fromDate(fields.expiresAt) : null,
    maxUses: fields.maxUses === null || fields.maxUses === undefined || fields.maxUses === "" ? null : Number(fields.maxUses),
    usedCount: 0,
    active: fields.active !== false,
    createdAt: serverTimestamp()
  });
  return code;
}

export async function adminSetVoucherActive(code, active) {
  await setDoc(doc(getDb(), "vouchers", normalizeVoucherCode(code)), { active: active === true }, { merge: true });
}

export async function adminDeleteVoucher(code) {
  await deleteDoc(doc(getDb(), "vouchers", normalizeVoucherCode(code)));
}

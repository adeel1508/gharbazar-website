/* GharBazar Reviews — reads APPROVED reviews only from the Firestore
   "reviews" collection and renders them on product pages and home cards.
   NEVER invents or seeds fake reviews: only real Firestore documents
   are shown. If a product has no approved reviews, nothing is shown.

   Fields per review document: productId, author, rating (1-5), text,
   createdAt, approved (boolean).

   Loaded on index.html and product.html (see INTEGRATION_SNIPPETS.md).
   Firestore is initialised here independently of js/app.js (which does
   not export its db handle): getApp() is reused when the app already
   exists, so this never double-initialises. The Firebase web config
   below is the same public client config already shipped in js/app.js —
   it is not a secret key. */

import { initializeApp, getApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getFirestore, collection, query, where, orderBy, getDocs, addDoc, deleteDoc, doc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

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

function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function starsHtml(rating) {
  const full = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)));
  return "★".repeat(full) + "☆".repeat(5 - full);
}

function formatReviewDate(createdAt) {
  try {
    if (createdAt && typeof createdAt.toDate === "function") return createdAt.toDate().toLocaleDateString();
    if (createdAt && createdAt.seconds) return new Date(createdAt.seconds * 1000).toLocaleDateString();
    if (createdAt) return new Date(createdAt).toLocaleDateString();
  } catch (e) { /* fall through */ }
  return "";
}

/** Approved reviews for one product, newest first. Returns [] on any error. */
export async function getApprovedReviews(productId) {
  try {
    const q = query(
      collection(getDb(), "reviews"),
      where("productId", "==", productId),
      where("approved", "==", true),
      orderBy("createdAt", "desc")
    );
    const snap = await getDocs(q);
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
  } catch (e) {
    console.warn("GharBazar reviews: could not load reviews for " + productId, e);
    return [];
  }
}

/* ---------- Admin helpers (used by admin.html) ---------- */

/** All reviews (approved + unapproved), newest first — admin only. */
export async function adminGetReviews() {
  const q = query(collection(getDb(), "reviews"), orderBy("createdAt", "desc"));
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

/** Add a review. Admin-added reviews are approved by default. */
export async function adminAddReview({ productId, author, rating, text, approved }) {
  const ref = await addDoc(collection(getDb(), "reviews"), {
    productId: String(productId),
    author: (author || "Anonymous").trim() || "Anonymous",
    rating: Math.max(1, Math.min(5, Number(rating) || 5)),
    text: String(text || "").trim(),
    approved: approved !== false,
    createdAt: serverTimestamp()
  });
  return ref.id;
}

export async function adminDeleteReview(id) {
  await deleteDoc(doc(getDb(), "reviews", id));
}

/* ---------- Customer-facing rendering ---------- */

async function renderProductReviewsSection(productId) {
  const detail = document.querySelector(".detail-content");
  if (!detail) return false; // not rendered yet — caller retries via observer
  let section = document.getElementById("reviews-section");
  if (!section) {
    section = document.createElement("section");
    section.id = "reviews-section";
    section.className = "card";
    section.style.marginTop = "24px";
    detail.insertAdjacentElement("afterend", section);
  }
  const reviews = await getApprovedReviews(productId);
  if (reviews.length === 0) {
    section.innerHTML = `
      <h2 style="font-size: 1.2rem; font-weight: 800; margin-bottom: 6px;">Customer Reviews</h2>
      <p style="color: var(--on-surface-variant); font-size: 0.95rem;">No reviews yet for this product.</p>`;
    return true;
  }
  const avg = reviews.reduce((s, r) => s + (Number(r.rating) || 0), 0) / reviews.length;
  section.innerHTML = `
    <h2 style="font-size: 1.2rem; font-weight: 800; margin-bottom: 4px;">Customer Reviews</h2>
    <p style="margin-bottom: 16px; font-size: 0.95rem;">
      <span style="color: #F59E0B; font-size: 1.1rem;">${starsHtml(avg)}</span>
      <strong>${avg.toFixed(1)} out of 5</strong>
      <span style="color: var(--on-surface-variant);">(${reviews.length} review${reviews.length === 1 ? "" : "s"})</span>
    </p>
    <div style="display: flex; flex-direction: column; gap: 14px;">
      ${reviews.map(r => `
        <div style="border-top: 1px solid var(--outline-variant); padding-top: 12px;">
          <div style="display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap;">
            <strong>${escapeHtml(r.author || "Anonymous")}</strong>
            <span style="color: var(--on-surface-variant); font-size: 0.85rem;">${escapeHtml(formatReviewDate(r.createdAt))}</span>
          </div>
          <div style="color: #F59E0B; margin: 2px 0 4px;">${starsHtml(r.rating)}</div>
          <p style="font-size: 0.95rem; margin: 0;">${escapeHtml(r.text || "")}</p>
        </div>
      `).join("")}
    </div>`;
  return true;
}

/** Fill every .product-rating placeholder that has a data-product-id.
    Shows "★ avg (n)" — shows nothing at all when a product has no
    approved reviews. */
async function fillCardRatings() {
  const placeholders = document.querySelectorAll(".product-rating[data-product-id]:not([data-gb-rated])");
  for (const el of placeholders) {
    el.setAttribute("data-gb-rated", "1");
    const productId = el.getAttribute("data-product-id");
    if (!productId) continue;
    const reviews = await getApprovedReviews(productId);
    if (reviews.length === 0) continue; // show nothing when no reviews exist
    const avg = reviews.reduce((s, r) => s + (Number(r.rating) || 0), 0) / reviews.length;
    el.innerHTML = `<span style="color: #F59E0B;">${starsHtml(avg)}</span> <span>${avg.toFixed(1)} (${reviews.length})</span>`;
    el.setAttribute("title", avg.toFixed(1) + " out of 5 from " + reviews.length + " review" + (reviews.length === 1 ? "" : "s"));
  }
}

function init() {
  const params = new URLSearchParams(window.location.search);
  const productId = params.get("id");

  if (productId) {
    // product.html renders .detail-content dynamically, so watch for it.
    const tryRender = () => {
      if (!document.querySelector(".detail-content")) return false;
      renderProductReviewsSection(productId);
      return true;
    };
    if (!tryRender()) {
      const observer = new MutationObserver(() => {
        if (document.querySelector(".detail-content")) {
          observer.disconnect();
          tryRender();
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }
  }

  // Home cards are also rendered dynamically — fill on load and on DOM changes.
  fillCardRatings();
  const cardObserver = new MutationObserver(() => fillCardRatings());
  cardObserver.observe(document.body, { childList: true, subtree: true });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}

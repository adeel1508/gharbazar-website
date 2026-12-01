/* GharBazar support form (contact.html).
   On submit the request is ALWAYS written to the Firestore
   "support_requests" collection (so it is visible in the admin panel),
   and ALSO posted to WORKER_BASE_URL + '/api/support' for email
   delivery when the Worker URL is set. The Firestore write is the
   source of truth — if the email post fails, the customer still sees
   success and the request is still in the admin panel. */

import { initializeApp, getApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getFirestore, collection, addDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDhACx9RMzpI34qaXm7T_TfDos-crWycZA",
  authDomain: "gharbazar-d8f79.firebaseapp.com",
  projectId: "gharbazar-d8f79",
  storageBucket: "gharbazar-d8f79.firebasestorage.app",
  messagingSenderId: "374383787334"
};

let _db = null;
function getDb() {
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

function getWorkerBaseUrl() {
  return (window.GHARBAZAR_CONFIG && window.GHARBAZAR_CONFIG.WORKER_BASE_URL) || "";
}

function init() {
  const form = document.getElementById("support-form");
  if (!form) return; // defensive: support form lives on contact.html only
  const statusEl = document.getElementById("support-status");
  const submitBtn = form.querySelector('button[type="submit"]');

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("support-name").value.trim();
    const contact = document.getElementById("support-contact").value.trim();
    const orderNumber = document.getElementById("support-order").value.trim();
    const issue = document.getElementById("support-issue").value.trim();

    if (!name || !contact || !issue) {
      if (statusEl) {
        statusEl.style.display = "block";
        statusEl.style.color = "var(--error)";
        statusEl.textContent = "Please fill in your name, phone/email and issue details.";
      }
      return;
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Sending…";
    }

    const payload = {
      name,
      contact,
      orderNumber: orderNumber || null,
      issue,
      status: "new",
      createdAt: serverTimestamp()
    };

    try {
      // 1) Always save to Firestore first — visible in the admin panel.
      await addDoc(collection(getDb(), "support_requests"), payload);

      // 2) Also notify the Worker for email delivery, when configured.
      const baseUrl = getWorkerBaseUrl();
      if (baseUrl) {
        try {
          await fetch(baseUrl.replace(/\/$/, "") + "/api/support", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name, contact, orderNumber, issue })
          });
        } catch (emailErr) {
          console.warn("GharBazar support: email notification failed, request is saved in Firestore.", emailErr);
        }
      }

      form.reset();
      if (statusEl) {
        statusEl.style.display = "block";
        statusEl.style.color = "var(--success)";
        statusEl.textContent = "Thank you! Your request has been received. Our team will contact you soon.";
      }
    } catch (err) {
      console.error("GharBazar support: failed to save request.", err);
      if (statusEl) {
        statusEl.style.display = "block";
        statusEl.style.color = "var(--error)";
        statusEl.textContent = "Sorry, we could not send your request. Please try again in a moment.";
      }
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Submit Request";
      }
    }
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}

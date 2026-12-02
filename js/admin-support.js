/* GharBazar Support Requests — admin-only helpers for admin.html.
   Reads the Firestore "support_requests" collection (written by the
   contact.html support form, js/support.js) and lets the admin mark
   requests resolved or delete them.

   Fields per request document: name, contact, orderNumber (or null),
   issue, status ("new" | "resolved"), createdAt.

   Firestore rules (firestore.rules): anyone may create a request
   (contact form, including guests); only the admin may read/update/
   delete them. Firestore is initialised here independently of
   js/app.js (which does not export its db handle): getApp() is reused
   when the app already exists, so this never double-initialises.
   The Firebase web config below is the same public client config
   already shipped in js/app.js — it is not a secret key. */

import { initializeApp, getApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getFirestore, collection, query, orderBy, getDocs, updateDoc, deleteDoc, doc } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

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

/** All support requests, newest first — admin only. */
export async function adminGetSupportRequests() {
  const q = query(collection(getDb(), "support_requests"), orderBy("createdAt", "desc"));
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

/** Mark a request resolved (or back to new). */
export async function adminUpdateSupportRequestStatus(id, status) {
  await updateDoc(doc(getDb(), "support_requests", id), { status });
}

/** Delete a request. */
export async function adminDeleteSupportRequest(id) {
  await deleteDoc(doc(getDb(), "support_requests", id));
}

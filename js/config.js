/* GharBazar site config — single place for environment-specific values.
   WORKER_BASE_URL is the base URL of the Cloudflare Worker backend
   (AI chat + support email). It is EMPTY until the Worker is deployed;
   chat.js and support.js read it from here and degrade gracefully
   (chat shows a "being set up" message, support form still saves to
   Firestore) while it is empty. Never hardcode the Worker URL anywhere
   else — always read window.GHARBAZAR_CONFIG.WORKER_BASE_URL. */

window.GHARBAZAR_CONFIG = {
  WORKER_BASE_URL: ''
};

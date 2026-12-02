/* GharBazar site config — single place for environment-specific values.
   WORKER_BASE_URL is the base URL of the Cloudflare Worker backend
   (AI chat + support email). It is EMPTY until the Worker is deployed;
   chat.js and support.js read it from here and degrade gracefully
   (chat shows a "being set up" message, support form still saves to
   Firestore) while it is empty. Never hardcode the Worker URL anywhere
   else — always read window.GHARBAZAR_CONFIG.WORKER_BASE_URL. */

window.GHARBAZAR_CONFIG = {
  // Worker deployed 2 Dec 2026 (gharbazar-backend, health OK). Chat and
  // support email activate once GEMINI_API_KEY + RESEND_API_KEY are set
  // as Worker secrets in the Cloudflare dashboard.
  WORKER_BASE_URL: 'https://gharbazar-backend.adeel-arif0786.workers.dev'
};

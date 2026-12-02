/* GharBazar AI live chat (contact.html).
   Plain script — no imports. Sends the customer's message to the
   Cloudflare Worker at WORKER_BASE_URL + '/api/chat' and shows the
   reply. All policy behaviour (no supplier names, store policies) is
   enforced by the Worker; this file only sends and receives messages.

   While WORKER_BASE_URL is empty (Worker not deployed yet) the chat
   shows a clear "being set up" message and never fabricates a reply. */

(function () {
  function getWorkerBaseUrl() {
    return (window.GHARBAZAR_CONFIG && window.GHARBAZAR_CONFIG.WORKER_BASE_URL) || "";
  }

  function init() {
    var box = document.getElementById("chat-box");
    if (!box) return; // defensive: chat lives on contact.html only
    var messagesEl = document.getElementById("chat-messages");
    var form = document.getElementById("chat-form");
    var input = document.getElementById("chat-input");
    var sendBtn = document.getElementById("chat-send-btn");
    var statusEl = document.getElementById("chat-status");
    if (!messagesEl || !form || !input) return;

    var history = [];

    function addMessage(text, who) {
      var div = document.createElement("div");
      div.className = "chat-message chat-message-" + who;
      div.textContent = text;
      messagesEl.appendChild(div);
      messagesEl.scrollTop = messagesEl.scrollHeight;
    }

    function setStatus(text) {
      if (statusEl) statusEl.textContent = text || "";
    }

    var baseUrl = getWorkerBaseUrl();
    if (!baseUrl) {
      addMessage(
        "Hi! Live chat is being set up right now — please use the support form below and we will get back to you by phone or email.",
        "assistant"
      );
      input.disabled = true;
      if (sendBtn) sendBtn.disabled = true;
      setStatus("Live chat is being set up. Please use the support form below.");
      return;
    }

    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var text = input.value.trim();
      if (!text) return;
      addMessage(text, "user");
      history.push({ role: "user", content: text });
      input.value = "";
      input.disabled = true;
      if (sendBtn) sendBtn.disabled = true;
      setStatus("Typing…");

      var typingEl = document.createElement("div");
      typingEl.className = "chat-message chat-message-assistant chat-typing";
      typingEl.textContent = "Typing…";
      messagesEl.appendChild(typingEl);
      messagesEl.scrollTop = messagesEl.scrollHeight;

      try {
        // One automatic retry: a single transient failure (slow mobile
        // data dropping the request, a one-off Gemini hiccup) must not
        // show the customer an error. Retry once after a 2s wait, keeping
        // the "Typing…" indicator and the disabled input throughout so
        // no error flashes in between. Only if the retry also fails do
        // we show the existing error message + status.
        var reply = "";
        var lastErr = null;
        for (var attempt = 0; attempt < 2; attempt++) {
          try {
            var res = await fetch(baseUrl.replace(/\/$/, "") + "/api/chat", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ message: text, history: history.slice(0, -1) })
            });
            if (!res.ok) throw new Error("Chat request failed (" + res.status + ")");
            var data = await res.json();
            reply = (data && (data.reply || data.message)) || "";
            if (!reply) throw new Error("Empty reply from chat service");
            break;
          } catch (err) {
            lastErr = err;
            reply = "";
            if (attempt === 0) {
              await new Promise(function (resolve) { setTimeout(resolve, 2000); });
            }
          }
        }
        if (!reply) throw lastErr;
        typingEl.remove();
        addMessage(reply, "assistant");
        history.push({ role: "assistant", content: reply });
        setStatus("");
      } catch (err) {
        typingEl.remove();
        addMessage(
          "Sorry, I could not reach our support assistant just now. Please use the support form below and we will get back to you.",
          "assistant"
        );
        setStatus("Could not reach live chat. Please use the support form below.");
      } finally {
        input.disabled = false;
        if (sendBtn) sendBtn.disabled = false;
        input.focus();
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

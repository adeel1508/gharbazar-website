/* GharBazar site-wide helpers — runs on every page.
   1) Injects footer links (Returns, Contact Us / Support) into every
      <footer> element (skipped if already present).
   2) Adds a floating "Chat with us" button that opens contact.html,
      where the live chat lives.
   Fully defensive: no-ops when elements are missing, never throws. */

(function () {
  function injectFooterLinks() {
    try {
      var footers = document.querySelectorAll("footer");
      footers.forEach(function (footer) {
        if (footer.querySelector('[data-gb-footer-links]')) return;
        var nav = document.createElement("nav");
        nav.setAttribute("data-gb-footer-links", "1");
        nav.style.marginTop = "10px";
        nav.style.fontSize = "0.9rem";
        nav.innerHTML =
          '<a href="returns.html" style="color: inherit; margin: 0 10px;">Returns</a>' +
          '<span aria-hidden="true">•</span>' +
          '<a href="contact.html" style="color: inherit; margin: 0 10px;">Contact Us / Support</a>';
        footer.appendChild(nav);
      });
    } catch (e) { /* never break the page for footer links */ }
  }

  function addFloatingChatButton() {
    try {
      if (document.querySelector('[data-gb-chat-fab]')) return;
      // No floating button on the contact page itself — the chat is there.
      if (/contact\.html$/.test(window.location.pathname)) return;
      var btn = document.createElement("a");
      btn.setAttribute("data-gb-chat-fab", "1");
      btn.href = "contact.html";
      btn.textContent = "Need help? Chat with us";
      btn.setAttribute("aria-label", "Chat with GharBazar support");
      btn.style.cssText =
        "position: fixed; right: 16px; bottom: 16px; z-index: 999;" +
        "background: var(--primary, #7A4A2B); color: #fff; font-weight: 700; font-size: 0.9rem;" +
        "padding: 12px 18px; border-radius: 999px; text-decoration: none;" +
        "box-shadow: 0 4px 14px rgba(0,0,0,0.25); font-family: inherit;";
      document.body.appendChild(btn);
    } catch (e) { /* never break the page for the chat button */ }
  }

  function init() {
    injectFooterLinks();
    addFloatingChatButton();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

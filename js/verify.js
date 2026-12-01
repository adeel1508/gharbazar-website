/**
 * GharBazar signup email-verification flow (standalone, classic script).
 *
 * Loaded by auth.html BEFORE its inline module script. The module calls:
 *
 *   window.GharBazarVerify.init({
 *     signUp: signUpWithEmail,   // from js/app.js — called ONLY after a verified code
 *     redirectTarget: "index.html",
 *     showAlert: fn, clearAlert: fn   // auth.html alert helpers
 *   });
 *
 * Then the signup form submit handler calls:
 *   window.GharBazarVerify.startSignup({ name, phone, email, password });
 *
 * Flow: send-code -> user enters 6-digit code -> verify-code ok ->
 * signUpWithEmail() creates the Firebase account -> redirect.
 * The account is NEVER created before a verified code. If the Worker is
 * unreachable or not configured, a clear error is shown and no account
 * is created. Google sign-in is untouched (Google already verifies email).
 *
 * Worker base URL comes from window.GHARBAZAR_CONFIG.WORKER_BASE_URL
 * (js/config.js, owned by the website build). Safe fallback: if it is
 * absent, verification is reported as not configured.
 *
 * No secrets in this file. The password lives only in memory for the
 * duration of this page (never localStorage / cookies).
 */
(function () {
  "use strict";

  var RESEND_COOLDOWN_SECONDS = 60;
  var CODE_EXPIRY_SECONDS = 600; // 10 minutes, matches the Worker
  var MAX_ATTEMPTS = 5;

  var opts = {};
  var pending = null; // { name, phone, email, password } — memory only
  var attemptsLeft = MAX_ATTEMPTS;
  var resendTimer = null;
  var expiryTimer = null;
  var resendRemaining = 0;
  var expiryRemaining = 0;

  function $(id) {
    return document.getElementById(id);
  }

  function workerBaseUrl() {
    var cfg = window.GHARBAZAR_CONFIG || {};
    var url =
      cfg.WORKER_BASE_URL || cfg.workerBaseUrl || window.GHARBAZAR_WORKER_URL || "";
    return String(url).replace(/\/+$/, "");
  }

  function showAlert(msg, isSuccess) {
    if (typeof opts.showAlert === "function") opts.showAlert(msg, isSuccess);
  }

  function clearAlert() {
    if (typeof opts.clearAlert === "function") opts.clearAlert();
  }

  function fmtClock(totalSeconds) {
    var m = Math.floor(totalSeconds / 60);
    var s = totalSeconds % 60;
    return m + ":" + (s < 10 ? "0" : "") + s;
  }

  function stopTimers() {
    if (resendTimer) clearInterval(resendTimer);
    if (expiryTimer) clearInterval(expiryTimer);
    resendTimer = null;
    expiryTimer = null;
  }

  function updateResendButton() {
    var btn = $("btn-verify-resend");
    if (!btn) return;
    if (resendRemaining > 0) {
      btn.disabled = true;
      btn.textContent = "Resend code (" + resendRemaining + "s)";
    } else {
      btn.disabled = false;
      btn.textContent = "Resend code";
    }
  }

  function startResendCooldown() {
    resendRemaining = RESEND_COOLDOWN_SECONDS;
    updateResendButton();
    if (resendTimer) clearInterval(resendTimer);
    resendTimer = setInterval(function () {
      resendRemaining -= 1;
      if (resendRemaining <= 0) {
        clearInterval(resendTimer);
        resendTimer = null;
        resendRemaining = 0;
      }
      updateResendButton();
    }, 1000);
  }

  function startExpiryCountdown() {
    expiryRemaining = CODE_EXPIRY_SECONDS;
    var label = $("verify-expiry");
    if (label) label.textContent = "Code expires in " + fmtClock(expiryRemaining);
    if (expiryTimer) clearInterval(expiryTimer);
    expiryTimer = setInterval(function () {
      expiryRemaining -= 1;
      if (expiryRemaining <= 0) {
        clearInterval(expiryTimer);
        expiryTimer = null;
        if (label) label.textContent = "Code expired. Please request a new code.";
        var verifyBtn = $("btn-verify-submit");
        if (verifyBtn) verifyBtn.disabled = true;
        return;
      }
      if (label) label.textContent = "Code expires in " + fmtClock(expiryRemaining);
    }, 1000);
  }

  function showStep2() {
    var signupForm = $("signup-form");
    var step = $("verify-step");
    if (signupForm) signupForm.style.display = "none";
    if (step) step.style.display = "block";
    var input = $("verify-code-input");
    if (input) {
      input.value = "";
      input.disabled = false;
      input.focus();
    }
    var verifyBtn = $("btn-verify-submit");
    if (verifyBtn) verifyBtn.disabled = false;
    var err = $("verify-error");
    if (err) {
      err.style.display = "none";
      err.textContent = "";
    }
  }

  function showVerifyError(msg) {
    var err = $("verify-error");
    if (err) {
      err.style.display = "block";
      err.textContent = msg;
    }
  }

  function clearVerifyError() {
    var err = $("verify-error");
    if (err) {
      err.style.display = "none";
      err.textContent = "";
    }
  }

  async function postJson(path, payload) {
    var base = workerBaseUrl();
    if (!base) {
      throw new Error("not_configured");
    }
    var res = await fetch(base + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    var data = null;
    try {
      data = await res.json();
    } catch (e) {
      data = null;
    }
    if (!res.ok && !data) {
      throw new Error("http_" + res.status);
    }
    return data || { ok: false, reason: "http_" + res.status };
  }

  async function sendCode(email) {
    var data = await postJson("/api/send-code", { email: email });
    if (!data.ok) {
      var reason = data.reason || "send_failed";
      if (reason === "too_soon") {
        throw new Error("Please wait a minute before requesting a new code.");
      }
      if (reason === "rate_limited") {
        throw new Error("Too many codes sent to this email. Please try again in an hour.");
      }
      if (reason === "email_failed") {
        throw new Error("We could not send the email. Please try again in a little while.");
      }
      throw new Error("We could not send the verification code. Please try again.");
    }
  }

  async function startSignup(details) {
    if (!details || !details.email || !details.password) return;
    var base = workerBaseUrl();
    if (!base) {
      showAlert(
        "Email verification is not set up yet. Please try again later — your account was not created.",
      );
      return;
    }
    pending = {
      name: details.name,
      phone: details.phone,
      email: details.email,
      password: details.password,
    };
    attemptsLeft = MAX_ATTEMPTS;
    clearAlert();
    clearVerifyError();
    var btn = $("btn-signup-submit");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Sending code...";
    }
    try {
      await sendCode(pending.email);
    } catch (e) {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Create Account";
      }
      if (e && e.message === "not_configured") {
        showAlert("Email verification is not set up yet. Please try again later.");
      } else if (e instanceof TypeError || (e && e.message && e.message.indexOf("Failed to fetch") !== -1)) {
        showAlert(
          "Could not reach the verification service. Please check your connection and try again — your account was not created.",
        );
      } else {
        showAlert(e && e.message ? e.message : "We could not send the verification code. Please try again.");
      }
      pending = null;
      return;
    }
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Create Account";
    }
    showStep2();
    startResendCooldown();
    startExpiryCountdown();
    showAlert(
      "Verification code sent to " + pending.email + ". Please check your inbox — and your spam folder too.",
      true,
    );
  }

  async function verifyCode() {
    if (!pending) return;
    var input = $("verify-code-input");
    var code = input ? input.value.trim() : "";
    if (!/^\d{6}$/.test(code)) {
      showVerifyError("Please enter the 6-digit code from your email.");
      return;
    }
    var btn = $("btn-verify-submit");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Verifying...";
    }
    clearVerifyError();
    var data;
    try {
      data = await postJson("/api/verify-code", { email: pending.email, code: code });
    } catch (e) {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Verify & Create Account";
      }
      showVerifyError(
        "Could not reach the verification service. Please check your connection and try again — your account was not created.",
      );
      return;
    }
    if (!data.ok) {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Verify & Create Account";
      }
      var reason = data.reason || "wrong_code";
      if (reason === "no_code") {
        showVerifyError("This code has expired or was already used. Please request a new code.");
      } else if (reason === "too_many_attempts") {
        stopTimers();
        showVerifyError("Too many wrong attempts. This code is no longer valid — please request a new code.");
      } else if (typeof data.attemptsLeft === "number") {
        attemptsLeft = data.attemptsLeft;
        showVerifyError(
          "Wrong code. " + attemptsLeft + (attemptsLeft === 1 ? " attempt" : " attempts") + " left.",
        );
      } else {
        showVerifyError("Wrong code. Please try again.");
      }
      return;
    }

    // Code verified — ONLY NOW create the Firebase account.
    var details = pending;
    pending = null;
    stopTimers();
    showAlert("Email verified! Creating your account...", true);
    try {
      await opts.signUp(details.email, details.password, details.name, details.phone);
      showAlert("Account created successfully! Redirecting...", true);
      setTimeout(function () {
        window.location.href = opts.redirectTarget || "index.html";
      }, 500);
    } catch (err) {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Verify & Create Account";
      }
      var msg = "Could not create your account. Please try signing up again.";
      if (opts.formatAuthError) {
        try {
          msg = opts.formatAuthError(err);
        } catch (e) {
          /* keep fallback message */
        }
      }
      showAlert(msg);
    }
  }

  async function resendCode() {
    if (!pending) return;
    if (resendRemaining > 0) return;
    var btn = $("btn-verify-resend");
    if (btn) btn.disabled = true;
    clearVerifyError();
    try {
      await sendCode(pending.email);
    } catch (e) {
      if (btn) btn.disabled = false;
      showVerifyError(
        e && e.message ? e.message : "We could not send a new code. Please try again.",
      );
      return;
    }
    attemptsLeft = MAX_ATTEMPTS;
    var input = $("verify-code-input");
    if (input) {
      input.value = "";
      input.disabled = false;
    }
    var verifyBtn = $("btn-verify-submit");
    if (verifyBtn) verifyBtn.disabled = false;
    startResendCooldown();
    startExpiryCountdown();
    showAlert("A new code was sent to " + pending.email + ". Please check your inbox — and your spam folder too.", true);
  }

  function backToSignup() {
    stopTimers();
    pending = null;
    var step = $("verify-step");
    if (step) step.style.display = "none";
    var signupForm = $("signup-form");
    if (signupForm) signupForm.style.display = "block";
    clearAlert();
    clearVerifyError();
  }

  function init(options) {
    opts = options || {};
    var verifyBtn = $("btn-verify-submit");
    if (verifyBtn) verifyBtn.addEventListener("click", verifyCode);
    var resendBtn = $("btn-verify-resend");
    if (resendBtn) resendBtn.addEventListener("click", resendCode);
    var backBtn = $("btn-verify-back");
    if (backBtn) backBtn.addEventListener("click", backToSignup);
    var input = $("verify-code-input");
    if (input) {
      input.addEventListener("input", function () {
        input.value = input.value.replace(/\D/g, "").slice(0, 6);
        clearVerifyError();
      });
      input.addEventListener("keydown", function (e) {
        if (e.key === "Enter") {
          e.preventDefault();
          verifyCode();
        }
      });
    }
  }

  window.GharBazarVerify = {
    init: init,
    startSignup: startSignup,
    verifyCode: verifyCode,
    resendCode: resendCode,
  };
})();

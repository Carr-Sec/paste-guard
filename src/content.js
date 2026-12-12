/*
 * Paste Guard content script. Runs only on AI chat sites (see manifest).
 * Checks what you paste and what you're about to send. Nothing leaves your browser.
 * MIT License, Carr-Sec.
 */
(function () {
  "use strict";
  const D = (typeof PasteGuardDetect !== "undefined") ? PasteGuardDetect : null;
  if (!D || window.__pasteGuard) return;
  window.__pasteGuard = true;

  const DEFAULTS = { enabled: true, checkSend: true, cats: { secrets: true, money: true, identity: true, contact: true }, caught: 0 };
  let settings = JSON.parse(JSON.stringify(DEFAULTS));
  const store = (typeof chrome !== "undefined" && chrome.storage && chrome.storage.sync) ? chrome.storage.sync : null;
  if (store) {
    store.get(DEFAULTS, (s) => { settings = Object.assign({}, DEFAULTS, s, { cats: Object.assign({}, DEFAULTS.cats, s.cats) }); });
    chrome.storage.onChanged.addListener((ch) => { Object.keys(ch).forEach((k) => (settings[k] = ch[k].newValue)); });
  }
  function bumpCaught(n) {
    settings.caught = (settings.caught || 0) + n;
    if (store) store.set({ caught: settings.caught });
  }

  // ---------- composer helpers ----------
  const isEditable = (el) => el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && /^(text|search|)$/i.test(el.type)) || el.isContentEditable);
  function composerOf(el) {
    if (!el) return null;
    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") return el;
    let n = el; while (n && n.parentElement && n.parentElement.isContentEditable) n = n.parentElement;
    return n && n.isContentEditable ? n : null;
  }
  const textOf = (el) => (el.tagName === "TEXTAREA" || el.tagName === "INPUT") ? el.value : el.innerText;
  function insertText(el, text) {
    el.focus();
    if (!document.execCommand("insertText", false, text)) {
      if ("value" in el && el.tagName !== "DIV") {
        const s = el.selectionStart, e = el.selectionEnd;
        el.value = el.value.slice(0, s) + text + el.value.slice(e);
        el.selectionStart = el.selectionEnd = s + text.length;
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
  }
  function replaceAll(el, text) {
    el.focus();
    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") el.select();
    else { const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
    insertText(el, text);
  }

  // ---------- warning box (shadow DOM so the site's styles can't touch it) ----------
  let host = null;
  function closeBox() { if (host) { host.remove(); host = null; } }
  function showBox(findings, mode, actions) {
    closeBox();
    host = document.createElement("div");
    host.setAttribute("data-paste-guard", "");
    host.style.cssText = "position:fixed;inset:0;z-index:2147483647";
    const root = host.attachShadow({ mode: "closed" });
    const groups = {};
    findings.forEach((f) => { (groups[f.label] = groups[f.label] || []).push(D.preview(f)); });
    const rows = Object.keys(groups).map((k) => `<li><b>${esc(k)}</b><span>${groups[k].slice(0, 3).map(esc).join(", ")}${groups[k].length > 3 ? " +" + (groups[k].length - 3) + " more" : ""}</span></li>`).join("");
    root.innerHTML = `<style>
      *{box-sizing:border-box;margin:0;padding:0}
      .bg{position:fixed;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;font:14px/1.5 ui-monospace,"SF Mono",Menlo,Consolas,monospace}
      .box{background:#0a0a0a;color:#eee;border:1px solid #fff;width:min(480px,92vw);padding:22px;box-shadow:0 20px 60px rgba(0,0,0,.6)}
      .k{font-size:11px;letter-spacing:.2em;color:#999}
      h2{font-size:18px;letter-spacing:.04em;margin:6px 0 10px;color:#fff}
      p{color:#bbb;font-size:13px}
      ul{list-style:none;margin:14px 0;border-top:1px solid #333}
      li{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid #333;font-size:13px}
      li span{color:#999;text-align:right;word-break:break-all}
      .row{display:flex;gap:8px;flex-wrap:wrap;margin-top:16px}
      button{font:inherit;font-size:13px;padding:9px 14px;border:1px solid #fff;background:#0a0a0a;color:#fff;cursor:pointer;flex:1}
      button.main{background:#fff;color:#000;font-weight:700}
      button:hover{outline:2px solid #fff;outline-offset:1px}
      .f{margin-top:12px;font-size:11px;color:#777}
    </style>
    <div class="bg"><div class="box" role="alertdialog" aria-modal="true" aria-labelledby="t">
      <div class="k">// PASTE GUARD</div>
      <h2 id="t">${mode === "paste" ? "You're about to paste private info" : "This message has private info in it"}</h2>
      <p>Anything you send to an AI can be stored, reviewed, or used for training. Here's what was found:</p>
      <ul>${rows}</ul>
      <div class="row">
        <button class="main" data-a="mask">${mode === "paste" ? "Paste with it hidden" : "Hide it, then I'll send"}</button>
        <button data-a="edit">${mode === "paste" ? "Cancel" : "Let me edit"}</button>
        <button data-a="anyway">${mode === "paste" ? "Paste anyway" : "Send anyway"}</button>
      </div>
      <div class="f">Checked on your device. Nothing was sent anywhere.</div>
    </div></div>`;
    root.addEventListener("click", (e) => {
      const a = e.target.closest("button") && e.target.closest("button").dataset.a;
      if (!a) { if (e.target.classList.contains("bg")) { closeBox(); actions.edit(); } return; }
      closeBox(); actions[a]();
    });
    root.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeBox(); actions.edit(); } });
    document.documentElement.appendChild(host);
    root.querySelector("button.main").focus();
  }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // ---------- paste ----------
  document.addEventListener("paste", (e) => {
    if (!settings.enabled) return;
    const target = composerOf(e.target);
    if (!target) return;
    const text = e.clipboardData && e.clipboardData.getData("text/plain");
    if (!text) return;
    const found = D.scan(text, { cats: settings.cats });
    if (!found.length) return;
    e.preventDefault(); e.stopImmediatePropagation();
    // remember where the cursor was so we can put the text back there
    const sel = getSelection(), range = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
    const start = target.selectionStart, end = target.selectionEnd;
    const restore = () => {
      target.focus();
      if ("selectionStart" in target && start != null && target.tagName !== "DIV") { target.selectionStart = start; target.selectionEnd = end; }
      else if (range) { sel.removeAllRanges(); sel.addRange(range); }
    };
    bumpCaught(found.length);
    showBox(found, "paste", {
      mask: () => { restore(); insertText(target, D.mask(text, found)); },
      anyway: () => { restore(); insertText(target, text); },
      edit: () => restore(),
    });
  }, true);

  // ---------- send (Enter key or send button) ----------
  let allowOnce = false;
  function checkBeforeSend(composer, resend, e) {
    if (!settings.enabled || !settings.checkSend || allowOnce) { allowOnce = false; return; }
    const text = textOf(composer);
    const found = D.scan(text, { cats: settings.cats });
    if (!found.length) return;
    e.preventDefault(); e.stopImmediatePropagation();
    bumpCaught(found.length);
    showBox(found, "send", {
      mask: () => replaceAll(composer, D.mask(text, found)),
      edit: () => composer.focus(),
      anyway: () => { allowOnce = true; resend(); },
    });
  }
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.shiftKey || e.isComposing || e.altKey) return;
    const c = composerOf(e.target);
    if (!c || c.tagName === "INPUT") return;
    checkBeforeSend(c, () => {
      c.focus();
      c.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
    }, e);
  }, true);

  const SEND_BTN = 'button[data-testid="send-button"],button[aria-label*="Send" i],button[aria-label*="Submit" i],button[type="submit"]';
  document.addEventListener("click", (e) => {
    const btn = e.target.closest && e.target.closest(SEND_BTN);
    if (!btn || (host && host.contains(btn))) return;
    const scope = btn.closest("form") || btn.closest("fieldset") || document;
    const active = composerOf(document.activeElement);
    const c = active || [...scope.querySelectorAll("textarea,[contenteditable=true],[contenteditable='']")].map(composerOf).find((x) => x && textOf(x).trim());
    if (!c) return;
    checkBeforeSend(c, () => btn.click(), e);
  }, true);
})();

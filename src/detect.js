/*
 * Paste Guard: finds personal and secret information in text.
 * Runs locally. No network. Works in the extension and in Node (for tests).
 * MIT License, Carr-Sec.
 */
(function (root) {
  "use strict";

  function luhn(num) {
    let sum = 0, alt = false;
    for (let i = num.length - 1; i >= 0; i--) {
      let n = +num[i];
      if (alt) { n *= 2; if (n > 9) n -= 9; }
      sum += n; alt = !alt;
    }
    return sum % 10 === 0;
  }
  function abaOk(n) {
    if (!/^\d{9}$/.test(n)) return false;
    const d = n.split("").map(Number);
    return (3 * (d[0] + d[3] + d[6]) + 7 * (d[1] + d[4] + d[7]) + (d[2] + d[5] + d[8])) % 10 === 0;
  }
  function ssnOk(s) {
    const d = s.replace(/\D/g, "");
    const a = d.slice(0, 3), g = d.slice(3, 5), n = d.slice(5);
    if (a === "000" || a === "666" || a[0] === "9" || g === "00" || n === "0000") return false;
    if (/^(\d)\1+$/.test(d) || d === "123456789") return false;
    return true;
  }

  const STREET = "(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Dr|Drive|Ln|Lane|Ct|Court|Way|Pl|Place|Pkwy|Parkway|Hwy|Highway|Cir|Circle|Ter|Terrace|Trl|Trail)";

  // category: which settings toggle controls it
  const RULES = [
    // Secrets
    { id: "privkey", cat: "secrets", label: "Private key", mask: "[PRIVATE KEY]", re: /-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----[\s\S]*?(?:-----END (?:[A-Z ]+ )?PRIVATE KEY-----|$)/g },
    { id: "anthropic", cat: "secrets", label: "Anthropic API key", mask: "[API KEY]", re: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g },
    { id: "openai", cat: "secrets", label: "OpenAI API key", mask: "[API KEY]", re: /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}\b/g },
    { id: "aws", cat: "secrets", label: "AWS access key", mask: "[API KEY]", re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
    { id: "github", cat: "secrets", label: "GitHub token", mask: "[API KEY]", re: /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/g },
    { id: "google", cat: "secrets", label: "Google API key", mask: "[API KEY]", re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
    { id: "stripe", cat: "secrets", label: "Stripe secret key", mask: "[API KEY]", re: /\b(?:sk|rk)_live_[0-9A-Za-z]{20,}\b/g },
    { id: "slack", cat: "secrets", label: "Slack token", mask: "[API KEY]", re: /\bxox[abposr]-[0-9A-Za-z-]{10,}\b/g },
    { id: "jwt", cat: "secrets", label: "Login token (JWT)", mask: "[TOKEN]", re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g },
    { id: "dburl", cat: "secrets", label: "Database password in a link", mask: "[DATABASE URL]", re: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/[^\s:@\/]+:[^\s@\/]+@[^\s]+/g },
    { id: "password", cat: "secrets", label: "Password", mask: "[PASSWORD]", group: 1,
      re: /\b(?:password|passwd|pwd|passcode|pass code|pin(?: code)?|login)\s*(?:is|=|:|-)\s*["']?([^\s"',;]{4,64})/gi },
    // Money
    { id: "card", cat: "money", label: "Card number", mask: "[CARD]", re: /\b(?:\d[ -]?){12,18}\d\b/g,
      ok: (m) => { const d = m.replace(/\D/g, ""); return d.length >= 13 && d.length <= 19 && luhn(d) && /^(?:4|5[1-5]|2[2-7]|3[47]|6(?:011|5)|3(?:0[0-5]|[68])|35)/.test(d); } },
    { id: "cvv", cat: "money", label: "Card security code", mask: "[CVV]", group: 1, re: /\b(?:cvv|cvc|cvv2|security code)\s*(?:is|=|:)?\s*(\d{3,4})\b/gi },
    { id: "routing", cat: "money", label: "Bank routing number", mask: "[ROUTING #]", group: 1, re: /\b(?:routing|aba|rtn)(?:\s*(?:number|no\.?|#))?\s*(?:is|=|:)?\s*(\d{9})\b/gi, ok: (m) => abaOk(m) },
    { id: "account", cat: "money", label: "Bank account number", mask: "[ACCOUNT #]", group: 1, re: /\b(?:account|acct)(?:\s*(?:number|no\.?|#))?\s*(?:is|=|:)?\s*(\d{6,17})\b/gi },
    { id: "iban", cat: "money", label: "IBAN bank number", mask: "[IBAN]", re: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/g, ok: (m) => m.replace(/ /g, "").length >= 15 },
    // Identity
    { id: "ssn", cat: "identity", label: "Social Security number", mask: "[SSN]", re: /\b\d{3}[- ]\d{2}[- ]\d{4}\b|\b(?:ssn|social security(?: number)?|social)\s*(?:#|no\.?|number)?\s*(?:is|:)?\s*\d{9}\b/gi,
      ok: (m) => ssnOk(m.replace(/^\D+/, "")) },
    { id: "dob", cat: "identity", label: "Date of birth", mask: "[DATE OF BIRTH]", re: /\b(?:dob|date of birth|birth ?date|born on|birthday is)\s*(?:is|:)?\s*(?:\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}|[A-Z][a-z]+\.? \d{1,2},? \d{4})/gi },
    { id: "passport", cat: "identity", label: "Passport or license number", mask: "[ID NUMBER]", group: 1, re: /\b(?:passport|driver'?s? licen[cs]e|DL)\s*(?:number|no\.?|#)?\s*(?:is|:)?\s*([A-Z0-9]{6,12})\b/gi },
    // Contact
    { id: "address", cat: "contact", label: "Home address", mask: "[ADDRESS]",
      re: new RegExp("\\b\\d{1,6}\\s+(?:[NSEW]\\.?\\s+)?(?:[A-Za-z0-9.'-]+\\s+){0,3}" + STREET + "\\b\\.?(?:,?\\s*(?:apt|unit|suite|#)\\s*[A-Za-z0-9-]+)?", "gi") },
    { id: "phone", cat: "contact", label: "Phone number", mask: "[PHONE]", re: /(?<![\d$])(?:\+?1[\s.-]?)?\(?[2-9]\d{2}\)?[\s.-]\d{3}[\s.-]\d{4}(?!\d)/g },
    { id: "email", cat: "contact", label: "Email address", mask: "[EMAIL]", re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
  ];

  const CATS = {
    secrets: "Passwords, API keys and tokens",
    money: "Card and bank numbers",
    identity: "SSN, date of birth and ID numbers",
    contact: "Home address, phone and email",
  };

  /** Find sensitive info. opts.cats = {secrets:true,...}. Returns [{id,cat,label,mask,start,end,text}] */
  function scan(text, opts) {
    const cats = (opts && opts.cats) || { secrets: true, money: true, identity: true, contact: true };
    const found = [];
    const overlaps = (s, e) => found.some((f) => s < f.end && f.start < e);
    for (const r of RULES) {
      if (!cats[r.cat]) continue;
      r.re.lastIndex = 0; let m;
      while ((m = r.re.exec(text))) {
        if (!m[0]) { r.re.lastIndex++; continue; }
        let s = m.index, val = m[0];
        if (r.group && m[r.group]) { s = m.index + m[0].indexOf(m[r.group]); val = m[r.group]; }
        const e = s + val.length;
        if (r.ok && !r.ok(val)) continue;
        if (overlaps(s, e)) continue;
        found.push({ id: r.id, cat: r.cat, label: r.label, mask: r.mask, start: s, end: e, text: val });
      }
    }
    return found.sort((a, b) => a.start - b.start);
  }

  /** Replace each finding with its placeholder. */
  function mask(text, findings) {
    let out = "", i = 0;
    for (const f of findings.slice().sort((a, b) => a.start - b.start)) { out += text.slice(i, f.start) + f.mask; i = f.end; }
    return out + text.slice(i);
  }

  /** Short safe preview of a match for the warning box (never shows the full secret). */
  function preview(f) {
    const t = f.text.replace(/\s+/g, " ");
    if (f.cat === "secrets" || f.cat === "money" || f.id === "ssn") {
      const tail = t.replace(/[^A-Za-z0-9]/g, "").slice(-4);
      return "ending in " + tail;
    }
    return t.length > 40 ? t.slice(0, 37) + "…" : t;
  }

  const api = { scan, mask, preview, CATS, RULES, luhn };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PasteGuardDetect = api;
})(typeof self !== "undefined" ? self : this);

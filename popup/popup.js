// Paste Guard settings. Saved with chrome.storage.sync (stays in your browser account).
const DEFAULTS = { enabled: true, checkSend: true, cats: { secrets: true, money: true, identity: true, contact: true }, caught: 0 };
const store = chrome.storage.sync;
store.get(DEFAULTS, (s) => {
  const cats = Object.assign({}, DEFAULTS.cats, s.cats);
  document.getElementById("enabled").checked = s.enabled;
  document.getElementById("checkSend").checked = s.checkSend;
  document.getElementById("caught").textContent = (s.caught || 0).toLocaleString();
  document.querySelectorAll("[data-cat]").forEach((el) => {
    el.checked = cats[el.dataset.cat] !== false;
    el.addEventListener("change", () => {
      cats[el.dataset.cat] = el.checked;
      store.set({ cats });
    });
  });
});
["enabled", "checkSend"].forEach((id) => document.getElementById(id).addEventListener("change", (e) => store.set({ [id]: e.target.checked })));

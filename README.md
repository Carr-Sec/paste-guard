# Paste Guard

**A browser extension that stops you from pasting passwords, card numbers, your SSN, API keys or your home address into an AI chat.**

People paste whole documents into ChatGPT and Claude without noticing what's inside: a resume with a home address and phone number, a config file with an API key, a screenshot description with a card number. Whatever you send can be stored, reviewed by staff or used for training.

Paste Guard checks what you paste, and what you're about to send, and warns you first.

![Paste Guard warning](docs/warning.png)

## What you get

- **Hide it**: swaps each item for a placeholder like `[CARD]`, `[SSN]` or `[API KEY]`, so the AI still understands your question.
- **Let me edit**: puts you back in the box to fix it yourself.
- **Send anyway**: your call.

The warning only shows the last 4 characters of anything secret, so someone looking over your shoulder doesn't see it either.

## What it catches

| Group | Examples |
|---|---|
| Passwords and keys | `password: ...`, OpenAI, Anthropic, AWS, GitHub, Google, Stripe and Slack keys, login tokens (JWT), database links with passwords, private keys |
| Card and bank | Card numbers (checked with the Luhn formula, so random numbers don't trigger it), security codes, routing numbers (checksum verified), account numbers, IBANs |
| Identity | Social Security numbers (invalid ranges skipped), dates of birth, passport and license numbers |
| Contact | Home addresses, phone numbers, email addresses |

Turn any group off in the settings popup.

![Paste Guard settings](docs/settings.png)

## Works on

ChatGPT, Claude, Gemini, Microsoft Copilot, Perplexity, DeepSeek, Grok, Mistral Le Chat and Meta AI.

## Privacy

- The only permission is `storage` (for your settings). No access to other sites, no network access, no analytics.
- It only runs on the AI chat sites listed above. You can check this in `manifest.json`.
- All checking happens on your device.

## Install

Until it's in the extension stores, install it from this repo:

**Chrome, Edge, Brave, Opera**
1. [Download this repo as a ZIP](https://github.com/Carr-Sec/paste-guard/archive/refs/heads/main.zip) and unzip it.
2. Go to `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and pick the unzipped folder.

**Firefox**
1. Download and unzip as above.
2. Go to `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on** → pick `manifest.json`.
   (Temporary add-ons are removed when Firefox restarts until it's signed on addons.mozilla.org.)

## Add a site

Open `manifest.json` and add the site's address to the `matches` list, then reload the extension. If its send button isn't caught, add a selector to `SEND_BTN` in `src/content.js`.

## Build on it

`src/detect.js` has no dependencies and works in Node, so you can reuse it in a CLI, a git hook or an AI agent's output check:

```js
const { scan, mask } = require("./src/detect.js");
const found = scan("my card is 4111 1111 1111 1111");
console.log(mask("my card is 4111 1111 1111 1111", found)); // my card is [CARD]
```

To test it, open `test/chat.html` with the extension's scripts loaded, or run the detection on your own samples.

## License

MIT. Made by [Carr.Sec](https://carrsec.pages.dev).

# Bleu

Track subscriptions and loan EMIs. Dark, liquid-glass web app, installable on iPhone from Safari (Share → Add to Home Screen).

```bash
npm install
npm run dev      # http://localhost:5191 via .claude/launch.json, or vite's default port
npm run dev:api  # the Worker on :8787 (vite proxies /api to it); only needed for reminders
npm run build
npm run deploy   # build + D1 migrations + wrangler deploy → https://bleu.amjadk.workers.dev
```

## How it is built

- Vite + React 19 + TypeScript, Motion for springs and gestures, Phosphor icons, simple-icons for brand logos and colours.
- Data lives in `localStorage` (`bleu:v1`), with an automatic encrypted online backup (below). Settings → Export backup / Restore from backup still work with files.
- `src/lib/date.ts` handles all dates as local `YYYY-MM-DD`; month-end due dates (31st) are kept per item via `day`.
- `src/lib/schedule.ts` handles next due dates, month totals, EMI amortisation and the debt-free date.
- No-cost EMIs (`noCost`) store the price as the principal at 0% interest; the editor splits the price over the tenure.
- Free plans are subscriptions with amount 0. `endsOn` is the last day: no charges on or after it, and the item reads as Ended the day after.

## Logos

- Known brands use simple-icons glyphs. Lenders simple-icons lacks (SBI, Kotak, Bajaj Finserv, IDFC FIRST, Tata Capital, HDB) have their marks in `src/lib/marks.ts`, taken from the official logos.
- For typed names, `src/lib/logos.ts` looks in two free sources: the App Store search API (sharp app icons; the country follows the chosen currency) and Clearbit's autocomplete (a domain, whose icon comes from Google's favicon service).
- Favicons smaller than 44 px (Google's generic globe) are rejected and the tile falls back to a monogram. Results are cached in `localStorage` (`bleu:logos`).
- The typed name goes to Apple and Clearbit, and the domain to Google.

## Debts

- Money owed to people or places (a friend for rent, gym fees). Add sheet → Debt, or Overview → Debts.
- Stored in their own list, `state.debts` (`src/lib/model.ts`), not as items, so subscriptions and EMIs are untouched. Data saved before debts existed loads with an empty list (`normalize` in `store.ts`), and backups and exports include debts.
- Each debt has a name, an optional reason and pay-by date, the full amount, and repayments. Left to pay is the amount minus repayments; at zero it is settled (`src/lib/debts.ts`).
- Overview: a Debts line in the summary card (open debts and how much is paid back), a Debts tab, and a banner for debts due within 3 days or late.
- Not yet: debts on the Calendar and in Insights, and push reminders for pay-by dates.

## Online backup

- `src/lib/backup.ts`: each install starts with a random 20-character code, and Settings → Backup → Use my own code swaps it for one the person picks (at least 8 characters, typed twice). Capitals, spaces and dashes are ignored when matching. The code is kept in `localStorage` (`bleu:backup`).
- About 1.5 s after any change, the whole state is encrypted on the phone with AES-GCM, using a key derived from the code with PBKDF2 (300k rounds, so short personal codes are slow to guess). It is stored in D1 (`backups` table) under a separate id derived the same way. The server never sees the code or readable data.
- Changes made offline save when the connection is back. Saves also run when the app goes to the background.
- On a new install, entering the code (Settings → Restore with a code, or Restore on the empty home screen) loads the backup and makes that code the install's code from then on. Undo switches back.
- Setting a new code refuses one that already has a backup (use Restore for that), saves everything under the new code, then deletes the backup under the old one.
- Removing the home-screen app on iPhone deletes its `localStorage`, code included, so the person has to remember the code. With a generated code the app warns until it has been copied once.
- `GET/PUT/DELETE /api/backup/:id` in `worker/index.ts`. Blobs are capped at 1 MB.

## Widget feed

`GET /api/widget` returns the active subscriptions and EMIs as a plain JSON
array, with CORS open, so a home-screen widget (Scriptable, Widgy, an Android
widget) can read it. No code, key, token or id is needed:

```json
[{ "name": "Netflix", "amount": 649, "currency": "INR", "type": "subscription",
   "cycle": "monthly", "nextDate": "2027-01-14" },
 { "name": "Car loan", "amount": 14870, "currency": "INR", "type": "emi",
   "cycle": "monthly", "nextDate": "2026-12-10", "endDate": "2030-04-10" }]
```

- Only active items with a charge coming: paused, ended, paid-off and deleted
  ones drop out, and so do free trackers (nothing to pay). Debts are not
  included. For an EMI, `nextDate` is the next unpaid installment, so it can be
  in the past. `endDate` is the last installment, EMIs only.
- `logo` is an https URL on this host, `/api/logo/<name>-<hash>.png`: the same
  tile the app shows (brand glyph on its colour, App Store icon, or the
  website's icon) as a 128 px square PNG, with square corners so the widget can
  round them. Left out when the app shows a monogram. The app sends a recipe
  for each logo with the feed; the Worker fetches the source itself, draws it
  with resvg (`worker/logo.ts`) and keeps the PNG in D1 (`logos` table). Only
  recipes the feed's owner published are served, and only App Store and
  Google favicon sources are fetched, so it is not an open image proxy.
- The app republishes after every backup save, and once a day on opening so the
  dates stay current. Responses are cached for up to a minute.
- **This feed is not encrypted.** Anyone with the URL sees those names, amounts
  and dates. The full backup is unchanged and still encrypted.
- Writing needs a key derived from the recovery code (a third PBKDF2 block, so
  the backup id and key are the same as before). The first install to publish
  owns the feed; others get 403. Only an install whose code was chosen, copied
  or restored publishes, so a fresh install with a throwaway code never takes it.
  Changing the code in Settings hands the feed over to the new code.
- Locked out (owner code lost): reset it, and the next app to publish owns it:
  `npx wrangler d1 execute bleu-db --remote --command "DELETE FROM widget_feed"`

## End-date reminders

`worker/` is a Cloudflare Worker that serves the app and `/api/push/*`.

- When reminders are on, the app sends the Worker its push endpoint, time zone and, for each subscription with an end date, the id, name and end date. Nothing else leaves the device.
- D1 (`bleu-db`, `migrations/`) keeps one row per device.
- An hourly cron sends reminders at 9:00 local time: 3 days before, the day before and on the last day, each once.
- Pushes carry no payload. They wake `public/sw.js`, which fetches the text from `/api/push/inbox`. The server only signs a VAPID token (ES256, WebCrypto).
- The VAPID private key is the `VAPID_PRIVATE_JWK` secret (`.dev.vars` locally, never committed). The public key is in `wrangler.jsonc`.
- On iPhone, Web Push works only in the home-screen app (iOS 16.4+). The iOS Simulator refuses web-app push subscriptions, so test on a real device.

## Liquid glass

`src/glass/` renders real refraction in every browser with WebGL2, Safari included, after iOS 26. Glass is only on the layer you operate (dock, buttons, segmented controls, sheets, toasts); cards stay plain light panels.

- **What it bends** (`engine.ts`, `snapshot.ts`). A page can't read its own pixels, so the glass has two sources: the app's background, which `engine.ts` paints (near-black with three soft glows in the colours of the biggest subscriptions), and a picture of the page. `snapshot.ts` makes that picture by copying `main.app` and its styles into an SVG `<foreignObject>`, which WebKit and Chrome both allow in WebGL. It is retaken once nothing has moved for a moment after a change, and uploaded in strips so no single frame is long. Each tab keeps its last picture. Scrolling just moves it. Pictures from other sites are inlined first. Google's favicons can't be read, so those logos become a tile in the brand's colour. If a capture fails, the glass bends the background only.
- **Layers.** `layer="page"` glass is part of the page and bends the background. `float` hovers over the page (dock, sheets, toasts) and bends both. `sheet` sits on a sheet.
- **Optics.** A thin slab whose edge curves down like a lens. Snell's law bends light inside that edge band only, so the middle stays calm. A hairline rim is brightest towards the light and on the opposite side. A finger lights the glass from inside, and the rims near it. The numbers are in `TONES` and `LIFTED`.
- **The lens** (`LensBar.tsx`) marks the choice in the dock and the segmented controls. Holding lifts it into a magnifying bubble, dragging stretches it with speed, letting go picks the nearest choice. The bar's glass draws the lens and every label itself, from pictures of the row, so the labels bend and split into colours at its edge and nothing on the page changes while it moves.
- **Motion.** `press` buttons swell and lean after the finger. The + button grows into the Add sheet. The switch knob turns into a drop of clear glass while held. Reduce Motion turns the stretching off.
- **Tilt** (`tilt.ts`, off by default, in Settings on phones) turns the light with the phone. iOS asks for permission, and can ask again after a launch.
- **Staying smooth.** The dock is drawn straight to the screen by one WebGL canvas (`mountStage`). Other pieces share a second context and are copied into a small canvas each; copying is the dear part, so keep moving things on the stage. A frame reads all positions first, then draws only what changed, and the loop stops when nothing moves. Glass on a sheet rides along while the sheet moves and is redrawn once it settles.
- **Animations.** Animate `transform` and `opacity` only, never `width`, `height`, `filter` or `backdrop-filter`. Entrances and idle motion are CSS keyframes (end of `index.css`), so they keep going while a new screen is being built.
- Without WebGL2, or with Reduce Transparency on, glass falls back to a frosted or solid panel.

## App icon

`design/app-icon.webp` is the source. The PNGs in `public/` are made from it with `sips`. iOS caches home-screen icons and shows a new one only after the app is removed and added again. **Removing it erases its data on the phone**, so only do that with the backup code from Settings saved and tested.

## iOS Shortcuts hook (phase 2 groundwork)

Opening `/#/hook?sms=<url-encoded SMS>` reads the debit amount and lender out of the message and marks the matching EMI's next installment paid. `/#/hook?paid=<name>&amount=<n>` does the same without an SMS.

On iOS a home-screen web app keeps its storage separate from Safari, and links opened from Shortcuts land in Safari. Reliable SMS auto-marking therefore needs a small sync backend, which is the next phase.

# Handoff: Маса за водка (shared vodka counter)

Updated 2026-12-08 for the next Claude session. The app UI is in Bulgarian. Ivan has been writing to Claude in English.

## Goal

A web app where Ivan and his friends each count the glasses of vodka they drink and record how they feel right now. Friends sit at named tables and see each other's status, tables compete in an hourly tournament, and each drink can be posted as a story: a photo with a glass in the bottom-right corner showing the person's totals.

On 2026-12-08 Ivan asked for the interface to look like an Apple app and work like a social network ("no AI-looking slop"), with a first screen that offers exactly two choices: join a table with a code, or open your own.

Hosting is GitHub Pages. Persistence is SQLite: a Cloudflare D1 database behind a small Cloudflare Worker API. Ivan chose both on 2026-12-08 (first "GitHub Pages instead of Cloudflare Pages", then "use SQLite" instead of Firebase). Firebase has been removed from the code.

## State

- `public/index.html`: the whole app, no build step, vanilla JS.
- `public/config.js`: sets `window.VODKA_API`, the base URL of the Worker. Empty means single-device mode (localStorage).
- `worker/src/index.js`: the API. `worker/schema.sql`: the tables. `worker/wrangler.toml`: Worker name `vodka-masa`, D1 binding `DB`.
- `.github/workflows/pages.yml`: deploys `public/` to GitHub Pages on every push to `master`.
- D1 database `vodka-masa` (id `8d251445-e12d-4244-9a0e-28581ff1ceb7`, region EEUR) exists on Ivan's Cloudflare account and has the schema applied. It was created through the Cloudflare connector.

Site: https://iamivanmihaylov.github.io/vodka-counter/

Verified locally (wrangler dev with a local SQLite file, headless Chromium phones): opening and joining tables from the two-choice start screen, wrong code, drinks with and without a story, water, mood with note, cheers from the feed and from the story viewer, the tournament across two tables, deleting a post, rename, leaving a table, invite and bad links, dragging sheets and the viewer, dark mode, reduced motion, and single-device mode. The API was also checked with curl for bad input, missing key, deleting someone else's entry, and CORS preflight.

The live API and site were tested the same day, see "Live" below.

## How it works

- Start screen: two rows, "Седни на маса с код" and "Отвори своя маса". Each opens a bottom sheet that asks for the code or the table name plus the person's name (the server makes the 8-character code). An invite link `?r=CODE` opens the join sheet with the code filled in, or goes straight in if the device already has a name. A code that does not exist sends the person back to the start screen.
- Main app: a tab bar with Маса (stories row and the feed), Хора (people, table code, invite), a round plus button (compose sheet: drink, water, story, mood with note), Турнир and Аз (own stats and settings).
- Sharing (Ivan asked on 2026-12-08 for a page to share the app with a link): `shareSheet()` shows a QR code, the link, a share button (where the browser has one) and a copy button. From "Покани" it shares the table (`?r=CODE`), with a switch to the app link; from "Сподели приложението" on the start screen and in Аз it shares the app. The QR is drawn as SVG with `public/qrcode.js` (qrcode-generator 2.0.4, MIT), loaded only when the sheet opens.
- Feed: `posts()` turns entries into posts, newest first. A photo taken within 3 minutes of the same person's drink is shown as one post with it. Each post has a "Наздраве" button (stored in `cheers`, shown at once and confirmed by the next sync). Authors delete their own posts from the three-dot button, after a confirmation sheet.
- Look and motion: system font, iOS-style grouped lists, one red tint, light and dark, translucent bars. Sheets and the story viewer are driven by a small spring in `index.html` (`spring`, `project`, `rubber`, `tracker`): they follow the finger, keep its velocity on release, and can be grabbed mid-animation. `prefers-reduced-motion` turns the springs and the story auto-advance off.
- Each device makes a random key once (localStorage `vodka-key`) and sends it as `Authorization: Bearer <key>` on writes. The server derives the public `uid` from a SHA-256 of the key, so people can add and delete only their own entries. Reads need only the room code.
- API: `POST /rooms`, `GET /leaderboard?room=CODE`, `GET /rooms/{code}?rev=N`, `PUT /rooms/{code}/me`, `POST /rooms/{code}/entries`, `DELETE /rooms/{code}/entries/{id}`, `PUT|DELETE /rooms/{code}/entries/{id}/cheer`, `GET /rooms/{code}/photos/{id}`.
- The app polls `GET /rooms/{code}?rev=N` every 5 seconds while the tab is visible. Each write bumps `rooms.rev`; an unchanged room answers `{rev, same:true, lb}`. Every answer carries the leaderboard as `lb`. The start screen polls `/leaderboard` every 20 seconds.
- Kinds of drink (Ivan asked on 2026-12-08 to choose the alcohol when posting): vodka, rakia, whisky, gin (40%), beer (5%), wine (12%). The plus sheet has a kind picker and amounts per kind (spirits 25/50/100 ml, beer 330/500, wine 150/250); the last kind and amount are remembered on the device. `entries.kind` holds it; entries without a kind are vodka. The list lives in `KINDS` in both `index.html` and the Worker and must stay in step.
- Tournament: every clock hour is a round. Tables are ranked by the pure alcohol logged in that hour by everyone at the table. `hourly.ml` stores it as ml of vodka with the same alcohol (`vodkaMl()` in the Worker), and the app shows it in grams. The Worker keeps per-table, per-hour totals in `hourly` (updated when a drink is added or deleted), so the board is a cheap read. The board shows table names and totals only, never room codes. It also names last hour's first table.
- Stories: recording a drink from the plus sheet also opens the camera if "История при всяка чаша" is on (default, stored in localStorage `vodka-story`). `compose()` shrinks the photo to at most 720 px and `drawBadge()` draws the glass badge (name, glass count inside a glass whose fill rises to full at 500 ml, ml, grams of alcohol, time) in the bottom-right corner. The result is a normal `photo` entry (JPEG, at most about 180 KB as a data URL, stored as a BLOB). "История" in the plus sheet (or the "Твоята" circle) posts a story without a drink. The stories row has one circle per person, with a red ring until this device has seen their latest story (localStorage `vodka-seen`). Tapping opens a full-screen viewer: 5 seconds per story, tap right or left to step, hold to pause, drag down to close. A person's latest story is also their avatar.
- Mood `level` is 0..4: Трезвен, Загрявам, Весел, Пиян, Зле.
- Limits in the Worker: 60 people and 3000 entries per room, 300 KB per request.

## Decisions to keep unless Ivan says otherwise

- The hourly leaderboard between tables was asked for by Ivan on 2026-12-08. Inside a table, the people list is still ordered by join time, not by amount drunk.
- No blood-alcohol estimate. The app shows ml, grams of pure alcohol (by the kind's typical strength, 0.789 g/ml) and standard drinks (10 g).
- A water button, a nudge after two drinks without water, and a short note with the 112 emergency number when someone marks "Зле".
- All user text and names are written with `textContent`.
- The leaderboard never exposes room codes, because anyone with a code can read that table and its stories.

## Deploying

- Site: push to `master`. Pages source is already set to GitHub Actions. Cloud sessions cannot reach the Pages settings API, but can read runs with `gh api repos/iamivanmihaylov/vodka-counter/actions/runs`.
- Worker: `cd worker && npx wrangler deploy` with a Cloudflare API token that has Workers Scripts edit. Never ask Ivan to paste a token into chat; use the secure credential form or the environment's network secrets for `api.cloudflare.com`.
- The Cloudflare connector in these sessions can create and query D1 databases but cannot upload Worker code.
- The session environment `vodka-counter` allows `iamivanmihaylov.github.io`, `vodka-masa.iamivanmihaylov.workers.dev`, `dash.cloudflare.com` and `api.cloudflare.com`.

## Live

- API: https://vodka-masa.iamivanmihaylov.workers.dev (Worker `vodka-masa`, deployed 2026-12-08 with `wrangler deploy` after Ivan approved a `wrangler login --device` code on his phone; the session logged out afterwards).
- `public/config.js` points the site at that address.
- The redesign (feed, stories viewer, cheers) went live the same evening: `cheers` table created through the connector, Worker redeployed, site pushed to `master`, then a three-phone run against the live site passed and the test tables were deleted.
- The approval page on Ivan's phone stayed blank in Chrome several times. What worked was sending the direct link `https://dash.cloudflare.com/oauth2/device/verify?user_code=CODE` (wrangler does not print it with `--browser=false`) and suggesting Safari.
- `deploy-pages` used to fail right after the upload with "No artifacts named github-pages were found" when upload and deploy ran in one job, so the workflow now has separate build and deploy jobs. If a run still fails that way, start a fresh run (push, or Actions → Run workflow); "re-run failed jobs" can upload a second artifact and fail again.
- To redeploy the Worker from a cloud session without an API key: allow `dash.cloudflare.com` and `api.cloudflare.com`, run `npx wrangler login --device --browser=false --scopes account:read user:read workers:write workers_scripts:write d1:write`, give Ivan the link and code (5 minute limit), then `npx wrangler deploy` in `worker/` and `npx wrangler logout`.

## Known gaps

- Rooms never expire. Old rooms and their photos stay in the database until deleted by hand.
- Anyone who has a room link can read that room, including photos. Room codes are random but not secret.
- No rate limiting on the API.
- A device that clears its browser storage gets a new key and can no longer delete its old entries.

# Handoff: Маса за водка (shared vodka counter)

Updated 2026-12-08 for the next Claude session. The app UI is in Bulgarian. Ivan has been writing to Claude in English.

## Goal

A web app where Ivan and his friends each count the glasses of vodka they drink and record how they feel right now. Friends sit at named tables and see each other's status, tables compete in an hourly tournament, and each drink can be posted as a story: a photo with a glass in the bottom-right corner showing the person's totals.

Hosting is GitHub Pages. Persistence is SQLite: a Cloudflare D1 database behind a small Cloudflare Worker API. Ivan chose both on 2026-12-08 (first "GitHub Pages instead of Cloudflare Pages", then "use SQLite" instead of Firebase). Firebase has been removed from the code.

## State

- `public/index.html`: the whole app, no build step, vanilla JS.
- `public/config.js`: sets `window.VODKA_API`, the base URL of the Worker. Empty means single-device mode (localStorage).
- `worker/src/index.js`: the API. `worker/schema.sql`: the tables. `worker/wrangler.toml`: Worker name `vodka-masa`, D1 binding `DB`.
- `.github/workflows/pages.yml`: deploys `public/` to GitHub Pages on every push to `master`.
- D1 database `vodka-masa` (id `8d251445-e12d-4244-9a0e-28581ff1ceb7`, region EEUR) exists on Ivan's Cloudflare account and has the schema applied. It was created through the Cloudflare connector.

Site: https://iamivanmihaylov.github.io/vodka-counter/

Verified locally (wrangler dev with a local SQLite file, two headless Chromium phones in one table): join, drinks, water, mood with note, photo, undo, live refresh on the other phone, reload, and that a person gets delete buttons only on their own entries. The API was also checked with curl for bad input, missing key, deleting someone else's entry, and CORS preflight.

The live API and site were tested the same day, see "Live" below.

## How it works

- Tables: the start screen has "Отвори нова маса" (asks for a table name; the server makes the 8-character code) and "Седни на масата" (type a friend's code). Invite links `?r=CODE` still work. A code that does not exist sends the person back to the start screen. The code is shown under "Масата".
- Each device makes a random key once (localStorage `vodka-key`) and sends it as `Authorization: Bearer <key>` on writes. The server derives the public `uid` from a SHA-256 of the key, so people can add and delete only their own entries. Reads need only the room code.
- API: `POST /rooms`, `GET /leaderboard?room=CODE`, `GET /rooms/{code}?rev=N`, `PUT /rooms/{code}/me`, `POST /rooms/{code}/entries`, `DELETE /rooms/{code}/entries/{id}`, `GET /rooms/{code}/photos/{id}`.
- The app polls `GET /rooms/{code}?rev=N` every 5 seconds while the tab is visible. Each write bumps `rooms.rev`; an unchanged room answers `{rev, same:true, lb}`. Every answer carries the leaderboard as `lb`. The start screen polls `/leaderboard` every 20 seconds.
- Tournament: every clock hour is a round. Tables are ranked by the ml of vodka logged in that hour by everyone at the table. The Worker keeps per-table, per-hour totals in `hourly` (updated when a drink is added or deleted), so the board is a cheap read. The board shows table names and totals only, never room codes. It also names last hour's first table.
- Stories: "+ 1 чаша" records the drink and, if "Снимай история при всяка чаша" is ticked (default, stored in localStorage `vodka-story`), opens the camera. `compose()` shrinks the photo to at most 720 px and `drawBadge()` draws the glass badge (name, glass count inside a glass whose fill rises to full at 500 ml, ml, grams of alcohol, time) in the bottom-right corner. The result is a normal `photo` entry (JPEG, at most about 180 KB as a data URL, stored as a BLOB). "Пусни история без чаша" posts a story without a drink. The strip "Истории" shows each person's latest story; tapping opens a full-screen viewer that steps through the table's stories.
- Mood `level` is 0..4: Трезвен, Загрявам, Весел, Пиян, Зле.
- Limits in the Worker: 60 people and 3000 entries per room, 300 KB per request.

## Decisions to keep unless Ivan says otherwise

- The hourly leaderboard between tables was asked for by Ivan on 2026-12-08. Inside a table, the people list is still ordered by join time, not by amount drunk.
- No blood-alcohol estimate. The app shows ml, grams of pure alcohol (40% ABV, 0.789 g/ml) and standard drinks (10 g).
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
- To redeploy the Worker from a cloud session without an API key: allow `dash.cloudflare.com` and `api.cloudflare.com`, run `npx wrangler login --device --browser=false --scopes account:read user:read workers:write workers_scripts:write d1:write`, give Ivan the link and code (5 minute limit), then `npx wrangler deploy` in `worker/` and `npx wrangler logout`.

## Known gaps

- Rooms never expire. Old rooms and their photos stay in the database until deleted by hand.
- Anyone who has a room link can read that room, including photos. Room codes are random but not secret.
- No rate limiting on the API.
- A device that clears its browser storage gets a new key and can no longer delete its old entries.

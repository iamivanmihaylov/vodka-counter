# Handoff: Маса за водка (shared vodka counter)

Updated 2026-12-08 for the next Claude session. The user (Ivan) prefers replies in Bulgarian. The app UI is in Bulgarian.

## Goal

A web app where Ivan and his friends each count the glasses of vodka they drink and record how they feel right now, plus a selfie. It must be online, with Firebase as the database and GitHub Pages as the host (Ivan moved it off Cloudflare Pages on 2026-12-08).

## State

Done:
- `public/index.html`: the whole app, no build step. Vanilla JS, Firebase JS SDK 10.12.2 loaded from gstatic by dynamic import.
- `public/firebase-config.js`: sets `window.FIREBASE_CONFIG`. It is `null` right now.
- `database.rules.json`: Realtime Database rules.
- `.github/workflows/pages.yml`: deploys `public/` to GitHub Pages on every push to `master`, and on manual dispatch.
- `README.md`: setup steps in Bulgarian.

The site URL is https://iamivanmihaylov.github.io/vodka-counter/. All paths in the app are relative, so it works under the `/vodka-counter/` prefix.

Verified: single-device mode (no Firebase config) in headless Chromium at phone size, served under a `/vodka-counter/` prefix. Adding drinks, water, mood with note, undo, delete and reload all work.

Not verified: anything that touches Firebase (anonymous sign-in, realtime sync, the rules). There is no Firebase project yet.

## How the app works

- Bare URL shows "Отвори нова маса", which makes an 8-character room code and puts it in the URL as `?r=CODE`. Friends join through that link.
- Each person enters a name (kept in localStorage), signs in anonymously, and writes only their own records.
- Data:
  - `rooms/{code}/members/{uid} = { name, joined }`
  - `rooms/{code}/entries/{id} = { uid, type, t, ml?, level?, note?, img? }` with `type` one of `drink`, `water`, `mood`, `photo`
- Mood `level` is 0..4: Трезвен, Загрявам, Весел, Пиян, Зле.
- Photos: `<input type="file" capture="user">`, shrunk on a canvas to a JPEG data URL of at most about 150 KB and stored in the entry's `img`. No Firebase Storage, so the free Spark plan is enough.
- If `window.FIREBASE_CONFIG` is missing `apiKey` or `databaseURL`, the app falls back to single-device mode in localStorage and shows a banner saying so.

## Decisions to keep unless Ivan says otherwise

- The table list is ordered by join time, not by amount drunk, so it does not turn into a drinking leaderboard.
- No blood-alcohol estimate. The app shows ml, grams of pure alcohol (40% ABV, 0.789 g/ml) and standard drinks (10 g).
- A water button, a nudge after two drinks without water, and a short note with the 112 emergency number when someone marks "Зле".
- All user text and names are written with `textContent`. Images are accepted only if they start with `data:image/jpeg;base64,`.

## Deploying

- Only Ivan can turn Pages on: repo Settings → Pages → Build and deployment → Source → **GitHub Actions**. Cloud sessions cannot reach the Pages settings API.
- After that, a push to `master` deploys. Check the run under the Actions tab (`gh api repos/iamivanmihaylov/vodka-counter/actions/runs`).
- A run that started before Pages was turned on fails at the configure or deploy step. Re-run it after the setting is changed.

## Next steps

1. Ask Ivan for the `firebaseConfig` of his Firebase project. He has to do these in the Firebase console himself: enable Anonymous sign-in, create a Realtime Database, publish `database.rules.json` in the Rules tab, add a Web app. The config must include `databaseURL`. The config is not a secret.
2. Put the config into `public/firebase-config.js` in place of `null` and push to `master`.
3. Test with two browsers on the same `?r=CODE` link: both names appear under "Масата", entries sync live, and one person cannot delete the other's entries.
4. If anonymous sign-in fails on the site, add `iamivanmihaylov.github.io` under Authentication → Settings → Authorized domains.

## Known gaps

- Rooms never expire. Old rooms and their photos stay in the database until deleted by hand.
- Anyone who has a room link can read that room, including photos. Room codes are random but not secret.
- The rules have not been run against the Firebase emulator.

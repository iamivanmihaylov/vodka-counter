# Маса за водка

Общ брояч на чаши водка. Всеки на масата добавя своите чаши, чаша вода и как се чувства. Всички виждат масата на живо.

- `public/index.html` – цялото приложение (без build стъпка)
- `public/config.js` – адресът на сървъра с общите маси
- `worker/` – малък API (Cloudflare Worker) пред SQLite база (Cloudflare D1): `src/index.js`, `schema.sql`, `wrangler.toml`
- `.github/workflows/pages.yml` – качва папката `public` в GitHub Pages при всеки push към `master`

Ако `window.VODKA_API` в `public/config.js` е празен, приложението работи само на едно устройство (записва в браузъра).

## 1. База данни и API (Cloudflare)

Данните стоят в D1 базата `vodka-masa` (SQLite) в Cloudflare акаунта. Таблиците са описани в `worker/schema.sql`.

Пускане на API-то (нужен е Cloudflare API token с право Workers Scripts: Edit):

```
cd worker
npx wrangler d1 execute vodka-masa --remote --file schema.sql   # само първия път или при нова таблица
npx wrangler deploy
```

Адресът, който `wrangler deploy` отпечата (`https://vodka-masa.<име>.workers.dev`), се слага във `public/config.js`.

Локално: `npx wrangler dev --local` в `worker/` пуска API-то на http://127.0.0.1:8787 с локален SQLite файл.

Всяко устройство си прави случаен ключ и го пази в браузъра. Сървърът показва на другите само хеш от него, така че всеки пише и трие само своите записи. Маса чете всеки, който знае кода ѝ.

## 2. GitHub Pages (хостинг)

Еднократно: в репото отвори Settings → Pages → Build and deployment → Source и избери **GitHub Actions**.

След това всеки push към `master` качва папката `public`. Ръчно пускане: раздел Actions → Deploy to GitHub Pages → Run workflow.

Адресът е https://iamivanmihaylov.github.io/vodka-counter/

Локално: `python3 -m http.server 8788 --directory public` и отвори http://localhost:8788

## Как се ползва

Отваряш адреса, натискаш „Отвори нова маса“, пишеш си името и пращаш линка с бутона „Покани приятели с линк“. Линкът съдържа кода на масата (`?r=КОД`).

## Данни

```
rooms(code, rev, created)                          -- rev расте при всяка промяна на масата
members(room, uid, name, joined)
entries(id, room, uid, type, t, ml, level, note)   -- type: drink | water | mood | photo
photos(entry_id, room, jpeg)
```

Снимките („Снимай ме“) се смаляват в браузъра до малък JPEG (до около 150 KB) и се пазят в същата база. Вижда ги всеки, който има линка на масата.

## Ако нещо не тръгне

- Deploy-ът в Actions пада с грешка за Pages → не е избран източник **GitHub Actions**. Избери го и пусни workflow-а пак.
- Банер „Работи само на това устройство“ → `window.VODKA_API` във `public/config.js` е празен.
- Банер „Няма връзка с масата“ → няма интернет или API-то не е пуснато (`npx wrangler deploy` в `worker/`).

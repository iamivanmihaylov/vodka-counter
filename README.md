# Маса за водка

Общ брояч на чаши водка. Всеки на масата добавя своите чаши, чаша вода и как се чувства. Всички виждат масата на живо.

- `public/index.html` – цялото приложение (без build стъпка)
- `public/firebase-config.js` – настройките на Firebase проекта
- `database.rules.json` – правилата за Realtime Database
- `.github/workflows/pages.yml` – качва папката `public` в GitHub Pages при всеки push към `master`

Без Firebase настройки приложението работи само на едно устройство (записва в браузъра).

## 1. Firebase (база данни)

1. В https://console.firebase.google.com създай проект.
2. Build → Authentication → Sign-in method → включи **Anonymous**.
3. Build → Realtime Database → Create database (регион europe-west1).
4. В раздел Rules на базата постави съдържанието на `database.rules.json` и натисни Publish.
5. Project settings → General → Your apps → добави Web app и копирай `firebaseConfig`.
   Провери, че в него има `databaseURL`.
6. Постави обекта в `public/firebase-config.js` на мястото на `null` и го качи в `master`.

`firebaseConfig` не е тайна. Достъпът се пази от правилата: всеки влиза анонимно, чете само маса, чийто код знае, и пише или трие само своите записи.

## 2. GitHub Pages (хостинг)

Еднократно: в репото отвори Settings → Pages → Build and deployment → Source и избери **GitHub Actions**.

След това всеки push към `master` качва папката `public`. Ръчно пускане: раздел Actions → Deploy to GitHub Pages → Run workflow.

Адресът е https://iamivanmihaylov.github.io/vodka-counter/

Локално: `python3 -m http.server 8788 --directory public` и отвори http://localhost:8788

## Как се ползва

Отваряш адреса, натискаш „Отвори нова маса“, пишеш си името и пращаш линка с бутона „Покани приятели с линк“. Линкът съдържа кода на масата (`?r=КОД`).

## Данни

```
rooms/{код}/members/{uid} = { name, joined }
rooms/{код}/entries/{id}  = { uid, type: "drink" | "water" | "mood" | "photo", ml?, level?, note?, img?, t }
```

Снимките („Снимай ме“) се смаляват в браузъра до малък JPEG (до около 150 KB) и се пазят в същата база като текст, така че не е нужен Firebase Storage. Вижда ги всеки, който има линка на масата.

## Ако нещо не тръгне

- Deploy-ът в Actions пада с грешка за Pages → не е избран източник **GitHub Actions** (стъпка 2). Избери го и пусни workflow-а пак.
- „Не е включен анонимният вход“ → стъпка 2 от Firebase.
- „Базата отказа достъп“ → правилата не са публикувани (стъпка 4 от Firebase).
- Входът не минава от адреса на сайта → добави домейна `iamivanmihaylov.github.io` в Authentication → Settings → Authorized domains.

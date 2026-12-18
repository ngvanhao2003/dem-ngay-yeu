# Love Days

A small app that counts the days you have been together, with milestones (100 days, 1 year, …), special days (Valentine's Day, birthdays, Christmas, …) and a celebration on each one. The interface is available in English and Vietnamese; switch it under Settings → Language.

- Works offline as an installable web app (PWA) and as an Android app (Capacitor).
- All data stays on the device. Back it up to a file from Settings and restore it on another device.

Live version: https://ngvanhao2003.github.io/dem-ngay-yeu/ (open it, then use "Add to Home Screen" to install).

## Development

```sh
npm install
npm run dev            # local dev server
npm test               # unit and UI tests (Vitest + jsdom)
npm run build          # production build in dist/
npm run check:offline  # build, then check the app loads offline in Chrome
```

### Android

```sh
npm run cap:sync
cd android && ./gradlew assembleDebug
```

Requires JDK 21 and the Android SDK.

## Translations

UI text lives in `src/messages.js` (one `en` and one `vi` dictionary with the same keys). Domain labels such as milestone and holiday names are in `src/date-utils.js`, `src/celebrate.js` and `src/theme.js`. A missing key throws, so the tests catch it.

## Docs

- [docs/iphone-testing.md](docs/iphone-testing.md): manual test checklist for a real iPhone.

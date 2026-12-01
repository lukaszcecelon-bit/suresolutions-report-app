# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: L7/A4 wg D7 — „Wyślij mailem” widoczny wszędzie | model: Opus medium | Codex: brak (mała zmiana)
Postęp: 1/3 wyniki z decyzji 2026-12-01 (W8+W9 ✔, L7/A4, W7)

## Stan (2026-12-01, W8+W9 → v1.15)
- Produkcja = GitHub `main` = v1.15 (fast-forward za zgodą człowieka 2026-12-01; deploy OK, Pages sprawdzone — bundel ma v1.15). CI na `ubuntu-24.04` — odpiąć po aktualizacji Playwrighta.
- W8: „Wymuś odświeżenie” najpierw sprawdza serwer (`serverReachable()` w `SWManager.jsx`), offline nic nie kasuje; W9: ErrorBoundary z backupem
  (+ awaryjny `.json`), druga siatka `inline` wokół strony w `App.jsx`. Build OK, `npm run test:e2e` 47/47; testy W8/W9 padają na v1.14.
- Partię zrobiono w sesji decyzyjnej — dyspozycja człowieka 2026-12-01: „Tak, rób tutaj” (tylko ta sesja, ten jeden wynik).
- Hipoteza (niesprawdzona na sprzęcie): Edge/Chrome na Windows mają `canShareFiles() === true`, więc „Wyślij mailem” (`ReportActionBar.jsx:74`) jest tam ukryty.
- Otwarte poza kolejką: `MediaUploader.removeItem` kasuje blob od razu, także gdy zapis padł; testy partii 1 nie sprawdzone na v1.8;
  sekcje 3/5 przeglądu (PRZEGLAD-2026-11-30.md) poza planem; pamięć Safari przy 30 zdjęciach niezmierzona na iPhonie.
- Poza Gitem od dawna: notatki SharePoint (4 pliki .md) i `.claude/` — nie ruszane.

## Obowiązujące decyzje
| # | decyzja | uzasadnienie (1 linia) |
|---|---|---|
| D1 | Każda zmiana kodu bumpuje wersję w `src/utils/version.js` i `package.json` | zasada z `version.js`; eksport stempluje wersją |
| D2 | Każda naprawa z przeglądu dostaje test E2E w `tests/smoke.spec.js` | dziś testy pokrywają tylko szczęśliwą ścieżkę |
| D3 | Pulpit „Analiza” i integracja SharePoint — nie teraz | człowiek 2026-11-30: „nie to ani pulpit ani integracja z sharepointem” |
| D4 | Data dnia tylko przez `todayLocal()` / `localDateOf()` z `src/utils/time.js` | `toISOString().slice(0,10)` daje dzień UTC (L1) |
| D5 | Braki krytyczne (`hard` w `validateReport.js`) blokują PDF dla klienta, mail i „Oznacz ukończony”; reszta „mimo to” | człowiek 2026-11-30: „Blokada krytycznych” |
| D6 | Kolejność: W8+W9 → L7/A4 → W7 (osobno, większe) | człowiek 2026-12-01: „W8+W9 (Recommended)” |
| D7 | L7/A4: „Wyślij mailem” widoczny zawsze; z udostępnianiem → PDF jako załącznik, bez → mailto + pobranie + potwierdzenie | człowiek 2026-12-01: „Pokaż wszędzie” |

## Cel i środowisko
PWA klient-only (React 18 + Vite, localStorage + IndexedDB), deploy GitHub Actions → Pages po pushu do `main`.
Dokumentacja: `APLIKACJA.md` (§4 „Ochrona przed utratą danych”). Testy: `npm run build` + `npm run test:e2e` (Playwright).

## Kolejne partie
- W7 — dwie karty z tym samym raportem nadpisują się bez ostrzeżenia (`storage.js`, `useAutoSave.js`) | model: Opus medium

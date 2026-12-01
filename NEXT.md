# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: wypchnięcie v1.14 na `main` — tylko za zgodą człowieka; potem decyzja L7/A4 albo W7–W9 | model: Opus medium | Codex: brak (decyzja człowieka, nie audyt)
Postęp: 3/3 partie napraw z przeglądu (PRZEGLAD-2026-11-30.md) + audyty v1.12 i P1/P3/P4 zamknięte

## Stan (2026-12-01, audyt P1/P3/P4 → v1.14)
- Produkcja = GitHub `main` = v1.13. v1.14 tylko na gałęzi `fix/partia-2-pdf-data` (niewypchnięta). CI przypięte do `ubuntu-24.04` — odpiąć po aktualizacji Playwrighta.
- Audyt P1/P3/P4 w trybie A (gpt-6-astra high, wyciąg 23k tok., orzekał Opus): 11 znalezisk. Przyjęte i naprawione: Z2, Z5, Z6, Z7 (tekst), Z11
  oraz zwalnianie canvasa/bitmapy w `imageScale.js` (z pola BRAKUJE). Odrzucone: Z9 (cmap regular = bold, 896 znaków — skrypt fontTools),
  Z10 (test: `中` → „?”, więc filtr widzi mapę fontu), Z8 (wszystkie źródła dataURL to JPEG), Z1/Z3/Z4 (tylko stare zdjęcia inline bez `originalId`).
- Build OK, `npm run test:e2e` 45/45. Nowe asercje (Z5/Z6/Z10 w teście P3+P4, nowy test reklamacji Z6) padają na v1.13.
- Otwarte: L7/A4 („Wyślij mailem” na urządzeniach z udostępnianiem, do decyzji); `MediaUploader.removeItem` kasuje blob od razu, także gdy zapis padł;
  testy partii 1 nie sprawdzone na v1.8; W7–W9 i sekcje 3/5 przeglądu poza planem; pamięć Safari przy 30 zdjęciach niezmierzona na iPhonie.
- Poza Gitem od dawna: notatki SharePoint (4 pliki .md) i `.claude/` — nie ruszane.

## Obowiązujące decyzje
| # | decyzja | uzasadnienie (1 linia) |
|---|---|---|
| D1 | Każda zmiana kodu bumpuje wersję w `src/utils/version.js` i `package.json` | zasada z `version.js`; eksport stempluje wersją |
| D2 | Każda naprawa z przeglądu dostaje test E2E w `tests/smoke.spec.js` | dziś testy pokrywają tylko szczęśliwą ścieżkę |
| D3 | Pulpit „Analiza” i integracja SharePoint — nie teraz | człowiek 2026-11-30: „nie to ani pulpit ani integracja z sharepointem” |
| D4 | Data dnia tylko przez `todayLocal()` / `localDateOf()` z `src/utils/time.js` | `toISOString().slice(0,10)` daje dzień UTC (L1) |
| D5 | Braki krytyczne (`hard` w `validateReport.js`) blokują PDF dla klienta, mail i „Oznacz ukończony”; reszta „mimo to” | człowiek 2026-11-30: „Blokada krytycznych” |

## Cel i środowisko
PWA klient-only (React 18 + Vite, localStorage + IndexedDB), deploy GitHub Actions → Pages po pushu do `main`.
Dokumentacja: `APLIKACJA.md` (§4 „Ochrona przed utratą danych”). Testy: `npm run build` + `npm run test:e2e` (Playwright).

## Kolejne partie
- „Wyślij mailem" na urządzeniach z udostępnianiem plików (L7/A4) — do decyzji człowieka | model: Opus medium
- W7–W9 (dwie karty, „Wymuś odświeżenie” offline, ErrorBoundary z backupem) — do decyzji człowieka | model: Opus medium

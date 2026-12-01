# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: W7 — dwie karty z tym samym raportem nadpisują się bez ostrzeżenia | model: Opus medium | Codex: brak (do oceny na starcie — W7 większa)
Postęp: 2/3 wyniki z decyzji 2026-12-01 (W8+W9 ✔, L7/A4 ✔, W7)

## Stan (2026-12-01, L7/A4 → v1.16)
- Produkcja = GitHub `main` = v1.15. v1.16 jest na gałęzi `fix/partia-2-pdf-data` — fast-forward `main` czeka na zgodę człowieka. CI na `ubuntu-24.04` — odpiąć po aktualizacji Playwrighta.
- L7/A4: „Wyślij mailem” w `ReportActionBar.jsx` widoczny zawsze (wcześniej `!canShare`); logika `emailReport` bez zmian. Pomoc i APLIKACJA.md §7 zaktualizowane.
  Build OK, `npm run test:e2e` 49/49; dwa nowe testy (Web Share podmieniony: sukces → załącznik PDF, błąd → pobranie + potwierdzenie) padają na v1.15.
- Niesprawdzone na sprzęcie: czy Edge/Chrome na Windows faktycznie dają `canShareFiles() === true` i czy Outlook jest w ich oknie udostępniania.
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

## Cel i środowisko
PWA klient-only (React 18 + Vite, localStorage + IndexedDB), deploy GitHub Actions → Pages po pushu do `main`.
Dokumentacja: `APLIKACJA.md` (§4 „Ochrona przed utratą danych”). Testy: `npm run build` + `npm run test:e2e` (Playwright).

Wykonane decyzje: `docs/DECYZJE.md`.

## Kolejne partie
- W7 — pliki: `storage.js`, `useAutoSave.js`; potem zadanie z decyzji 2026-12-01 zamknięte | model: Opus medium

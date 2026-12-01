# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: audyt diffu v1.12 (`facc9f2..HEAD`, src) i poprawki znalezisk | model: Opus medium | Codex: gpt-6-astra high audyt diffu (tryb A)
Postęp: 3/3 partie napraw z przeglądu (PRZEGLAD-2026-11-30.md, „Proponowana kolejność napraw”); audyt v1.12 otwarty

## Stan (2026-12-01, partia 3)
- Produkcja = GitHub `main` = v1.8. Lokalnie v1.12 na gałęzi `fix/partia-2-pdf-data`, niewypchnięta, bez merge — czeka na zgodę człowieka.
- Partia 3 zrobiona: W3–W5 (walidacja + migracja przy imporcie, `updatedAt` źródła, stop na 1. błędzie zapisu), L2 (zmiana nocna w uruchomieniu),
  L3, L4 (blokada krytycznych — D5), L5 (licznik `-2` w numerze), L6, L7 (mail: share pliku albo potwierdzenie; naprawiona nakładka zasłaniająca pytanie), L8.
- Build OK, `npm run test:e2e` 38/38. 9 nowych testów (W3, W4, W5, L2, L3+L8, L4, L5, L6, L7) — wszystkie padają na kodzie v1.11.
- Opis: `APLIKACJA.md` §4 (import v1.12) i §12 (v1.12); w przeglądzie W3–W5, L1–L8 odhaczone.
- Otwarte: `MediaUploader.removeItem` kasuje blob od razu, także gdy zapis raportu padł; P1/P3/P4 nieaudytowane; testy partii 1 nie sprawdzone na v1.8;
  W7–W9 i sekcje 3/5 przeglądu poza planem 3 partii. Import nie jest transakcją: raporty zapisane przed błędem zostają (komunikat to mówi).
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
- Audyt P1/P3/P4 z wyciągiem `imageScale.js`, zbieraczy zdjęć i `pdf/core.js` (opcjonalnie) | model: Opus medium
- W7–W9 (dwie karty, „Wymuś odświeżenie” offline, ErrorBoundary z backupem) — do decyzji człowieka | model: Opus medium

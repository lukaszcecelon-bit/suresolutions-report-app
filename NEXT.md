# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: audyt P1/P3/P4 (wyciąg `imageScale.js`, zbieracze zdjęć, `pdf/core.js`) | model: Opus medium | Codex: gpt-6-astra high audyt (tryb A, jeśli limit wrócił)
Postęp: 3/3 partie napraw z przeglądu (PRZEGLAD-2026-11-30.md) + audyt v1.12 zamknięty (8/9 znalezisk potwierdzonych i naprawionych)

## Stan (2026-12-01, audyt v1.12 → v1.13)
- Produkcja = GitHub `main` = v1.13 (fast-forward z `fix/partia-2-pdf-data` za zgodą człowieka 2026-12-01; Pages sprawdzone — bundel ma v1.13).
  CI przypięte do `ubuntu-24.04` (Playwright 1.60 nie ma Chromium na 26.04) — odpiąć po aktualizacji Playwrighta.
- Audyt diffu `facc9f2..20f8a91` w trybie C (GPT: limit wyczerpany 2026-12-01; recenzent Sonnet, orzekał Opus): 9 znalezisk, 8 potwierdzonych
  (A1–A8, opis `APLIKACJA.md` §12 v1.13), 1 fałszywe (brak bumpu `package.json`).
- Build OK, `npm run test:e2e` 44/44. 6 nowych testów (A1, A2, A3, A5, A6, A7+A8) — wszystkie padają na kodzie v1.12.
- Otwarte: gałąź udostępniania w `emailReport` (L7/A4) nieosiągalna — „Wyślij mailem" widać tylko bez `canShareFiles()`, więc na desktopie
  z udostępnianiem jest tylko „Udostępnij PDF"; `runArtifact` przy błędzie share pobiera plik bez komunikatu. Do decyzji, czy pokazać mail obok share.
- Otwarte dalej: `MediaUploader.removeItem` kasuje blob od razu, także gdy zapis padł; P1/P3/P4 nieaudytowane; testy partii 1 nie sprawdzone na v1.8;
  W7–W9 i sekcje 3/5 przeglądu poza planem. Import nie jest transakcją (komunikat to mówi).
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

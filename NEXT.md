# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: CZEKA NA CZŁOWIEKA — wdrożenie v1.18 na produkcję (fast-forward `main`), potem wybór tematu | model: Opus medium | Codex: brak (do oceny po wyborze tematu)
Postęp: przegląd 2026-11-30, sekcje 1–4: 28/31 punktów ✔ (zostają P5, P7, P9)

## Stan (2026-12-01, P8+P6 → v1.18)
- Gałąź `fix/partia-2-pdf-data` = v1.18, **niewdrożona**; produkcja (`main`) = v1.17. Wdrożenie tylko za zgodą człowieka.
- Wybór człowieka 2026-12-01: najpierw „1: PDF (P3+P4)” — okazały się zrobione w v1.10 (brakowało ✔ w przeglądzie); potem „P8+P6 (PDF klienta)”.
- P8: notatka „paczka ZIP / kliknij nazwę” i linki do wideo tylko w PDF-ie z paczki (`ctx.inPackage`); sam PDF: „pliki są przekazywane osobno”.
- P6: realny tylko w kolumnach bez stałej szerokości (tabela wideo) — `breakLongTokens` dzieli słowa > 30 mm przed obliczeniem szerokości; numer w nagłówku łamany. Tabele ze stałą szerokością były w porządku (jsPDF tnie słowa).
- Build OK; nowy test „P8+P6” pada na v1.17 (opis łamany po 4 litery), przechodzi na v1.18. Łamanie numeru w nagłówku bez testu i nieobejrzane.
- Przegląd: ✔ dopisane przy W6–W9, P3, P4, P6, P8. Otwarte: P5 (adnotacja 48 MP), P7 (pamięć podglądu PDF), P9 (duże wideo w ZIP/backupie), sekcja 5.
- Otwarte poza kolejką: `MediaUploader.removeItem` kasuje blob od razu, także gdy zapis padł; pamięć Safari przy 30 zdjęciach niezmierzona; CI na `ubuntu-24.04` — odpiąć po aktualizacji Playwrighta.
- Niesprawdzone na sprzęcie: Edge/Chrome na Windows `canShareFiles()` + Outlook (v1.16); dwie karty na iPhonie (W7).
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
Dokumentacja: `APLIKACJA.md` (§4 „Ochrona przed utratą danych”). Testy: `npm run build` + `npm run test:e2e` (Playwright, testuje `dist` — najpierw build).
Status przeglądu: `PRZEGLAD-2026-11-30.md` (✔ = zrobione; przed propozycją tematu sprawdź `git log -S` w kodzie).

Wykonane decyzje: `docs/DECYZJE.md`.

## Kolejne partie
- Wdrożenie v1.18: fast-forward `main` + push, sprawdzenie Pages | model: Sonnet medium
- Następny temat do wyboru: P5 / P7 / P9 / `removeItem` / sekcja 5 przeglądu | model: Opus medium

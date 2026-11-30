# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: naprawy importu i reguł W3–W5, L2–L8 (przegląd, „Partia 3”) | model: Sonnet medium | Codex: gpt-6-astra high audyt diffu po wdrożeniu (tryb A)
Postęp: 2/3 partie napraw z przeglądu (PRZEGLAD-2026-11-30.md, „Proponowana kolejność napraw”) + audyt v1.9/v1.10 zrobiony

## Stan (2026-11-30, audyt diffu)
- Produkcja = GitHub `main` = v1.8. Lokalnie v1.11 na gałęzi `fix/partia-2-pdf-data`, niewypchnięta, bez merge — czeka na zgodę człowieka.
- Audyt Codexa (gpt-6-astra high, diff `main..` src): 4 znaleziska, wszystkie potwierdzone i naprawione w v1.11:
  Z1 „Nadpisz” a wspólne id mediów, Z2 GC po nieudanym zapisie, Z3 GC w trakcie importu, Z4 reload po nieudanym zapisie.
  Każde ma test E2E (Z1–Z4); na kodzie v1.10 4/4 FAIL. Build OK, `npm run test:e2e` 29/29.
- Codex nie miał materiału do P1/P3/P4 (imageScale.js, zbieracze zdjęć, fonty) — te naprawy nieaudytowane.
- Otwarte: `MediaUploader.removeItem` kasuje blob od razu, także gdy zapis raportu padł (po reloadzie raport wskazuje brakujące zdjęcie; P3 to zgłasza) — przed diffem, poza zakresem;
  testy partii 1 nie sprawdzone na kodzie v1.8; `APLIKACJA.md` bez opisu v1.10 (v1.11 opisane w §4).
- Poza Gitem od dawna: notatki SharePoint (4 pliki .md) i `.claude/` — nie ruszane.

## Obowiązujące decyzje
| # | decyzja | uzasadnienie (1 linia) |
|---|---|---|
| D1 | Każda zmiana kodu bumpuje wersję w `src/utils/version.js` i `package.json` | zasada z `version.js`; eksport stempluje wersją |
| D2 | Każda naprawa z przeglądu dostaje test E2E w `tests/smoke.spec.js` | dziś testy pokrywają tylko szczęśliwą ścieżkę |
| D3 | Pulpit „Analiza” i integracja SharePoint — nie teraz | człowiek 2026-11-30: „nie to ani pulpit ani integracja z sharepointem” |
| D4 | Data dnia tylko przez `todayLocal()` / `localDateOf()` z `src/utils/time.js` | `toISOString().slice(0,10)` daje dzień UTC (L1) |

## Cel i środowisko
PWA klient-only (React 18 + Vite, localStorage + IndexedDB), deploy GitHub Actions → Pages po pushu do `main`.
Dokumentacja: `APLIKACJA.md` (§4 „Ochrona przed utratą danych”). Testy: `npm run build` + `npm run test:e2e` (Playwright).

## Kolejne partie
- Audyt P1/P3/P4 z wyciągiem `imageScale.js`, zbieraczy zdjęć i `pdf/core.js` (opcjonalnie) | model: Opus medium

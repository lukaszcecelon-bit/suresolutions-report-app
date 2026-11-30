# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: audyt diffu v1.9+v1.10 (`main..fix/partia-2-pdf-data`) przez Codexa, poprawki z audytu | model: Opus medium | Codex: gpt-6-astra high audyt diffu (tryb A)
Postęp: 2/3 partie napraw z przeglądu (PRZEGLAD-2026-11-30.md, „Proponowana kolejność napraw”)

## Stan (2026-11-30, partia 2)
- Produkcja = GitHub `main` = v1.8. Lokalnie v1.10 na gałęzi `fix/partia-2-pdf-data` (od `fix/partia-1-utrata-danych`),
  niewypchnięta, bez merge — czeka na zgodę człowieka.
- Zrobione L1, P1–P4, W6 (v1.10); każda naprawa ma test E2E (5 nowych). Build OK, `npm run test:e2e` 25/25.
  Nowe testy na kodzie v1.9: 5/5 FAIL (łapią błędy).
- Otwarte: audyt diffu przez Codexa (partia 1 i 2) nie wykonany — przeniesiony do osobnej partii (koszt kontekstu);
  testy partii 1 nie sprawdzone na kodzie v1.8; `APLIKACJA.md` bez opisu zmian v1.10.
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
Dokumentacja: `APLIKACJA.md` (§4 „Ochrona przed utratą danych (v1.9)”). Testy: `npm run build` + `npm run test:e2e` (Playwright).

## Kolejne partie
- Naprawy importu i reguł: W3–W5, L2–L8 (przegląd, „Partia 3”) | model: Sonnet medium

# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: naprawy PDF i daty L1, P1–P4, W6 (PRZEGLAD-2026-11-30.md, „Partia 2”) | model: Opus medium | Codex: gpt-6-astra high audyt diffu (tryb A)
Postęp: 1/3 partie napraw z przeglądu (PRZEGLAD-2026-11-30.md, „Proponowana kolejność napraw”)

## Stan (2026-11-30, partia 1)
- Produkcja = GitHub `main` = v1.8. Lokalnie v1.9 na gałęzi `fix/partia-1-utrata-danych`
  (od `docs/przeglad-slabych-punktow`), niewypchnięta, bez merge — czeka na zgodę człowieka.
- Zrobione K1–K5, W1, W2; każda naprawa ma test E2E (8 nowych). Build OK, E2E 20/20.
- Na tej maszynie brak przeglądarek Playwrighta: E2E uruchomione na zainstalowanym Chrome
  (`channel: 'chrome'`, konfiguracja tymczasowa poza repo). `npm run test:e2e` w czystej postaci
  wymaga `npx playwright install chromium` (pobranie — za zgodą człowieka).
- Otwarte: audyt diffu przez Codexa nie wykonany; testy nie sprawdzone na kodzie v1.8 (czy padają).
- Poza Gitem od dawna: notatki SharePoint (4 pliki .md) i `.claude/` — nie ruszane.

## Obowiązujące decyzje
| # | decyzja | uzasadnienie (1 linia) |
|---|---|---|
| D1 | Każda zmiana kodu bumpuje wersję w `src/utils/version.js` i `package.json` | zasada z `version.js`; eksport stempluje wersją |
| D2 | Każda naprawa z przeglądu dostaje test E2E w `tests/smoke.spec.js` | dziś testy pokrywają tylko szczęśliwą ścieżkę |
| D3 | Pulpit „Analiza” i integracja SharePoint — nie teraz | człowiek 2026-11-30: „nie to ani pulpit ani integracja z sharepointem” |

## Cel i środowisko
PWA klient-only (React 18 + Vite, localStorage + IndexedDB), deploy GitHub Actions → Pages po pushu do `main`.
Dokumentacja: `APLIKACJA.md` (§4 „Ochrona przed utratą danych (v1.9)”). Testy: `npm run build` + `npm run test:e2e` (Playwright).

## Kolejne partie
- Naprawy importu i reguł: W3–W5, L2–L8 (przegląd, „Partia 3”) | model: Sonnet medium

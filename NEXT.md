# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: naprawy utraty danych K1–K5 + W1–W2 z testami E2E (PRZEGLAD-2026-11-30.md, „Partia 1”) | model: Opus medium | Codex: gpt-6-astra high audyt diffu (tryb A)
Postęp: 0/3 partie napraw z przeglądu (PRZEGLAD-2026-11-30.md, „Proponowana kolejność napraw”)

## Stan (2026-11-30, przegląd słabych punktów)
- Produkcja = GitHub `main` = v1.8 (`51f258a`), deploy zielony; brak PR i issues.
- Przegląd całego kodu zapisany w `PRZEGLAD-2026-11-30.md`, na gałęzi `docs/przeglad-slabych-punktow`
  (niewypchnięta). Kod bez zmian.
- Wynik: 5 krytycznych (K1–K5: media dzielone przez „Kopię” przy imporcie, import nadpisujący zdjęcia
  przed decyzją, sprzątanie mediów kasujące zdjęcia uszkodzonego wpisu, cichy błąd zapisu, usuwanie
  zdjęcia jednym tapem), ~30 ważnych/drobnych. Punkty ✔ sprawdzone w kodzie.
- Poza Gitem od dawna: `ANALIZA-SHAREPOINT-BEZPIECZENSTWO.md`, `INSTRUKCJA-ENTRA.md`,
  `INSTRUKCJA-PRZEPLYW-ARCHIWIZACJA.md`, `PLAN-SHAREPOINT.md`, `.claude/` — nie ruszane.

## Obowiązujące decyzje
| # | decyzja | uzasadnienie (1 linia) |
|---|---|---|
| D1 | Każda zmiana kodu bumpuje wersję w `src/utils/version.js` i `package.json` | zasada z `version.js`; eksport stempluje wersją |
| D2 | Każda naprawa z przeglądu dostaje test E2E w `tests/smoke.spec.js` | dziś testy pokrywają tylko szczęśliwą ścieżkę |
| D3 | Pulpit „Analiza” i integracja SharePoint — nie teraz | człowiek 2026-11-30: „nie to ani pulpit ani integracja z sharepointem” |

## Cel i środowisko
PWA klient-only (React 18 + Vite, localStorage + IndexedDB), deploy GitHub Actions → Pages po pushu do `main`.
Dokumentacja: `APLIKACJA.md`. Testy: `npm run build` + `npm run test:e2e` (Playwright).

## Kolejne partie
- Naprawy PDF i daty: L1, P1–P4, W6 (przegląd, „Partia 2”) | model: Opus medium
- Naprawy importu i reguł: W3–W5, L2–L8 (przegląd, „Partia 3”) | model: Sonnet medium

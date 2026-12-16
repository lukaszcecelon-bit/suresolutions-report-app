# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: sekcja 5a — `pdfjs-dist` (CVE-2024-4367: podnieść albo `isEvalSupported: false`) + `npm audit --omit=dev` | model: Opus medium | Codex: brak (zależność + 1 plik)
Postęp: przegląd 2026-11-30 sekcja 5: 0/4

## Stan (2026-12-16, partia v1.24 — usunięte moduły prototyp / ticket / reklamacja)
- Produkcja = `main` = v1.24 (`2585bcc`), wdrożone 2026-12-16 za zgodą człowieka („Tak, wdróż”); deploy Pages OK, bundel na produkcji ma v1.24. `fix/partia-2-pdf-data` = `main`.
- v1.24: zostały 3 typy (serwis, SAT/FAT, uruchomienie). Usunięte: 3 formularze, 3 moduły PDF, rejestr ticketów XLSX, strefa „Wewnętrzne” i segment stref, kolumny/arkusze tych typów w eksporcie analitycznym, kategorie ticketu i e-mail zakupowca w Ustawieniach, opisy w Pomocy/onboardingu, raport prototypu w skryptach marketingu.
- Stare raporty usuniętych typów: zostają w pamięci i w pełnym backupie, niewidoczne na listach (`isActiveType`); import pomija je z komunikatem (D13).
- Build OK; `test:e2e` 55/55 (−5 testów ticketu/reklamacji, +2 testy v1.24). Podgląd 375 px: wybór typu i lista sprawdzone.
- Poza Gitem od dawna: notatki SharePoint (4 pliki .md) i `.claude/` — nie ruszane.

## Obowiązujące decyzje
| # | decyzja | uzasadnienie (1 linia) |
|---|---|---|
| D1 | Każda zmiana kodu bumpuje wersję w `src/utils/version.js` i `package.json` | zasada z `version.js`; eksport stempluje wersją |
| D2 | Każda naprawa z przeglądu dostaje test E2E w `tests/smoke.spec.js` | dziś testy pokrywają tylko szczęśliwą ścieżkę |
| D3 | Pulpit „Analiza” i integracja SharePoint — nie teraz | człowiek 2026-11-30: „nie to ani pulpit ani integracja z sharepointem” |
| D4 | Data dnia tylko przez `todayLocal()` / `localDateOf()` z `src/utils/time.js` | `toISOString().slice(0,10)` daje dzień UTC (L1) |
| D5 | Braki krytyczne (`hard` w `validateReport.js`) blokują PDF dla klienta, mail i „Oznacz ukończony”; reszta „mimo to” | człowiek 2026-11-30: „Blokada krytycznych” |
| D8 | P7 (pamięć podglądu PDF) i P9 (duże wideo w ZIP/backupie) — nie robimy | człowiek 2026-12-02: „pozostałe dwa w ogóle nie robimy” |
| D9 | Pliki mediów kasuje tylko `saveReport` po udanym zapisie (kolejka `queueMediaDelete`), nigdy komponent od razu | v1.20: nieudany zapis zostawiał raport bez zdjęć |
| D13 | Moduły testów prototypu, ticketu z montażu i reklamacji usunięte na stałe — nie przywracać. Stare raporty tych typów nie są kasowane (ukryte, w backupie); import je pomija | człowiek 2026-12-16: „to decyzja ostateczna, wykonaj”; nieskasowanie danych — domyślne zabezpieczenie wykonawcy |

## Cel i środowisko
PWA klient-only (React 18 + Vite, localStorage + IndexedDB), deploy GitHub Actions → Pages po pushu do `main`.
Dokumentacja: `APLIKACJA.md` (§4 „Ochrona przed utratą danych”). Testy: `npm run build` + `npm run test:e2e` (Playwright, testuje `dist` — najpierw build).
Status przeglądu: `PRZEGLAD-2026-11-30.md` (✔ = zrobione; przed propozycją tematu sprawdź `git log -S` w kodzie).

Wykonane decyzje: `docs/DECYZJE.md`.

## Kolejne partie
- Sekcja 5b: `DEPLOY.md` do stanu z kontem GitHub i Pages | model: Sonnet medium
- Sekcja 5c: przegląd luk w testach (import z konfliktem, pełna pamięć, usuwanie, północ) — dopisać tylko brakujące | model: Opus medium
- Sekcja 5d: wspólny szkielet 3 formularzy — najpierw partia „-0” z planem (`szkielet_plan.md`), kod bez zmian | model: Opus high

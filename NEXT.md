# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: wdrożenie v1.26 na produkcję (merge `fix/partia-2-pdf-data` → `main`, push, deploy Pages) — po zgodzie człowieka | model: Sonnet medium
Postęp: przegląd 2026-11-30 sekcja 5: 4/4

## Stan (2026-12-16, partia 5d: szkielet formularzy)
- Produkcja = `main` = v1.25. Gałąź `fix/partia-2-pdf-data` = v1.26 (szkielet), niewdrożona.
- 5d: kroki 1–7 z `szkielet_plan.md` zrobione — `useReportForm.js`, `SectionCard`, `ListItemCard`/`AddButton`, `ClientLocationFields`, Uruchomienie 991 → 679 linii (`commissioningTime.js`, `reports/commissioning/`).
- Bramki: build OK, E2E 59/59 (nowy test „5d: SAT/FAT — dodaj i usuń…”; po kroku 6 było 58/58).
- `nowISO` w Uruchomieniu zostało (7 użyć, nie alias); `package-lock.json` od dawna na 0.44 — bez zmian.
- Poza Gitem od dawna: notatki SharePoint (4 pliki .md) i `.claude/`, nie ruszane.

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
| D14 | pdf.js zostaje na 3.x z `isEvalSupported: false`; podniesienie do 4.x/5.x tylko jako osobna partia | 4.x/5.x zmienia plik workera (`.mjs`) i wymagania przeglądarki telefonów; obejście zamyka CVE |
| D15 | Uruchomienie nie blokuje ukończonego raportu; „Oznacz ukończony” mówi to wprost (`useReportPage({ lockOnFinish: false })`) | 5d, pytanie 2 bez odpowiedzi → domyślne: edycja obserwacji i zatrzymań po sesji jest celowa |
| D13 | Moduły testów prototypu, ticketu z montażu i reklamacji usunięte na stałe — nie przywracać. Stare raporty tych typów nie są kasowane (ukryte, w backupie); import je pomija | człowiek 2026-12-16: „to decyzja ostateczna, wykonaj”; nieskasowanie danych — domyślne zabezpieczenie wykonawcy |

## Cel i środowisko
PWA klient-only (React 18 + Vite, localStorage + IndexedDB), deploy GitHub Actions → Pages po pushu do `main`.
Dokumentacja: `APLIKACJA.md` (§4 „Ochrona przed utratą danych”). Testy: `npm run build` + `npm run test:e2e` (Playwright, testuje `dist` — najpierw build).
Status przeglądu: `PRZEGLAD-2026-11-30.md` (✔ = zrobione; przed propozycją tematu sprawdź `git log -S` w kodzie).

Wykonane decyzje: `docs/DECYZJE.md`.

## Kolejne partie
- Opcjonalnie: `npm audit fix` (bez `--force`) dla `tar`/`glob`/`semver`/`brace-expansion` + build + E2E | model: Sonnet medium

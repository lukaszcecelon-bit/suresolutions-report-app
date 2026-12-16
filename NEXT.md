# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: sekcja 5d — wdrożenie szkieletu wg `szkielet_plan.md` (kroki 1–7, v1.26) | model: Opus high
Postęp: przegląd 2026-11-30 sekcja 5: 3/4

## Stan (2026-12-16, partia 5d-0: plan szkieletu)
- Produkcja = `main` = v1.25 (`3364704`), deploy Pages OK. Kod aplikacji bez zmian od v1.25.
- 5d-0: plan w `szkielet_plan.md` (pomiar duplikacji, 7 kroków, ok. 150 linii zysku). L1 już naprawione centralnie, formularzy 3, więc zysk umiarkowany.
- CZEKA NA CZŁOWIEKA (`szkielet_plan.md`, „Pytania”): 1) zakres — domyślnie kroki 1–7, tańszy wariant: tylko 6+1; 2) Uruchomienie bez blokady po ukończeniu, a „Oznacz ukończony” obiecuje blokadę — domyślnie poprawić tekst, blokady nie dodawać.
- `fix/partia-2-pdf-data` wyprzedza `main` o commity dokumentacji i testów, bez wdrożenia (push `main` zrobi zbędny deploy tej samej v1.25).
- Otwarte drobne: `APLIKACJA.md` §11–12 nieaktualne („12 testów”, „Aktualna wersja: v1.24”) — poprawić przy najbliższej zmianie kodu.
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
| D13 | Moduły testów prototypu, ticketu z montażu i reklamacji usunięte na stałe — nie przywracać. Stare raporty tych typów nie są kasowane (ukryte, w backupie); import je pomija | człowiek 2026-12-16: „to decyzja ostateczna, wykonaj”; nieskasowanie danych — domyślne zabezpieczenie wykonawcy |

## Cel i środowisko
PWA klient-only (React 18 + Vite, localStorage + IndexedDB), deploy GitHub Actions → Pages po pushu do `main`.
Dokumentacja: `APLIKACJA.md` (§4 „Ochrona przed utratą danych”). Testy: `npm run build` + `npm run test:e2e` (Playwright, testuje `dist` — najpierw build).
Status przeglądu: `PRZEGLAD-2026-11-30.md` (✔ = zrobione; przed propozycją tematu sprawdź `git log -S` w kodzie).

Wykonane decyzje: `docs/DECYZJE.md`.

## Kolejne partie
- Opcjonalnie: `npm audit fix` (bez `--force`) dla `tar`/`glob`/`semver`/`brace-expansion` + build + E2E | model: Sonnet medium

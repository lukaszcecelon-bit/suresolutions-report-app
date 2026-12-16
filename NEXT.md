# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: wybór kolejnego zakresu z audytu (człowiek) | model: Opus high | Codex: brak (każda poprawka z testem E2E — w wątku)
Postęp: zakres D25 12/12 poprawek (v1.35) — zakres wykonany

## Stan (2026-12-16, partia 7)
- v1.35 (commit „Partia 7”): D5 układ na telefonie. E2 `ReportTopBar` zawija grupy (nic nie nachodzi przy 320–375 px). E3 `StopsTable` poniżej 640 px = karty z „✎ Edytuj” na ekranie (`useMediaQuery`, jedna wersja w DOM), tabela bez łamania czasu. E4 po schowaniu dużego stopera pod nagłówkiem — pasek `fixed` ze stoperem i „⏸ ZATRZYMAJ” (`IntersectionObserver`, rootMargin −64 px). E6 karty Start/lista: `cardTitle` = klient · projekt, numer w drugiej linii.
- Bramki: build OK, E2E 99/99. 4 nowe testy D5 — wszystkie padają na v1.34 (sprawdzone na buildzie; E2 dopiero przy 320 px, w fontach Chromium testowego 375 px się mieści).
- Poza D5 zostaje z E6: wyróżnienie trwającej sesji uruchomienia na karcie (dziś tylko „Roboczy”) — kandydat do wyboru człowieka.
- v1.35 na produkcji: `main` = 36702df (fast-forward z `fix/partia-2-pdf-data`, człowiek 2026-12-16: „Push to main”), deploy OK, strona serwuje v1.35; na iPhonie v1.31–v1.35 niesprawdzone.
- Poza Gitem: notatki SharePoint (4 pliki .md) i `.claude/` (D3).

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
| D15 | Uruchomienie nie blokuje ukończonego raportu; „Oznacz ukończony” mówi to wprost (`useReportPage({ lockOnFinish: false })`) | 5d, pytanie 2 bez odpowiedzi → domyślne: edycja obserwacji i zatrzymań po sesji jest celowa |
| D13 | Moduły testów prototypu, ticketu z montażu i reklamacji usunięte na stałe — nie przywracać. Stare raporty tych typów nie są kasowane (ukryte, w backupie); import je pomija | człowiek 2026-12-16: „to decyzja ostateczna, wykonaj”; nieskasowanie danych — domyślne zabezpieczenie wykonawcy |
| D16 | pdf.js tylko przez `src/utils/pdfjs.js` i tylko build `legacy` | zwykły build 6.x wymaga `Map.getOrInsertComputed`/`Math.sumPrecise` — Safari na iPhonach ich nie ma; test pilnuje |
| D17 | `xlsx` tylko z CDN SheetJS (tarball w `package.json`), nigdy `npm install xlsx` | npm kończy się na 0.18.5 z lukami; test pilnuje |
| D18 | `overrides`: `workbox-build` → `glob` ^15; usunąć, gdy workbox-build sam przejdzie na glob ≥ 15 | luki glob/minimatch tylko w buildzie; lista precache sprawdzona bez zmian |
| D19 | Nie robimy: React 19, Tailwind 4, `@vitejs/plugin-react` 6, odpięcie `ubuntu-24.04` w CI — nie proponować bez nowego powodu (luka, koniec wsparcia, wymóg biblioteki) | człowiek 2026-12-16: „Nie robimy nic z powyższych” |
| D25 | Zakres po D20: A12, A13, A14, A18, C1, C3, D3, D4 (v1.32), potem A15, A16, A17, D5 (osobne partie); C2, C4, C5, D6–D9 i propozycje P — później | człowiek 2026-12-16: „8 małych + 4 średnie” |
| D23 | Zdjęcia > 16 MP: zostaje pomniejszenie do ~16 MP przy edycji, nie trzymamy oryginału 48 MP (A19 nie robimy) | człowiek 2026-12-16: „4. A” |

## Cel i środowisko
PWA klient-only (React 18 + Vite 8, localStorage + IndexedDB), deploy GitHub Actions (Node 24) → Pages po pushu do `main`.
Dokumentacja: `APLIKACJA.md` (§4 „Ochrona przed utratą danych”, §12 wersje). Testy: `npm run build` + `npm run test:e2e` (Playwright, testuje `dist` — najpierw build).
Porównanie PDF: `PDF_DUMP_DIR=<katalog> npm run test:e2e` przed i po zmianie, potem tekst + render stron (skrypt jednorazowy, poza repo).
Audyt v1.29: `AUDYT-2026-12-16.md` (lista poprawek, pakiety A–D). Wykonane decyzje: `docs/DECYZJE.md`.

## Kolejne partie
- później (D25): C2, C4, C5, D6–D9, propozycje P z audytu i reszta E6 (trwająca sesja na karcie listy) — wybór człowieka | model: Opus high

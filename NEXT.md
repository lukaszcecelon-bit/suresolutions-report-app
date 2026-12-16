# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: decyzja człowieka — wypchnięcie v1.31 na `main` i zakres dalszych poprawek z audytu (A12–A18, pakiet C, D3–D9) | model: Opus high | Codex: brak (każda poprawka z testem E2E — w wątku)
Postęp: zakres D20 19/19 poprawek (v1.30 + v1.31); poza D20 na liście audytu zostaje 19 pozycji (A12–A18, C1–C5, D3–D9)

## Stan (2026-12-16, wdrożenie D20, partia 3)
- v1.30 (54d1d79): pakiet A (A1–A11, edytor zdjęć), audyt-D1 (SAT/FAT „nie oceniono”), audyt-D2 (powód zatrzymania wymagany).
- v1.31 (b56a33d): pakiet B — `shapesSize` przy adnotacjach (B1), „Nadpisz” bierze zdjęcie edytowane na drugim urządzeniu (B2) i zapisuje zmienione pliki pod nowymi id (B5), backup z kontrolą braków (B3), PDF-ED z czasem ostatniego zapisu (B4), cache `medium` z rozmiarem źródła (B6).
- Bramki: build OK, E2E 79/79; 18 nowych testów (13 + 5), każdy pada na wersji poprzedniej. P5 poprawiony: pozycja „sprzed v1.19” nie ma `shapesSize`.
- Decyzja wykonawcy (B3): sam brak pliku wideo nie blokuje stempla backupu (PDF-ED celowo go nie niesie); brak zdjęcia blokuje.
- Gałąź `fix/partia-2-pdf-data`, NIEwypchnięta — produkcja nadal v1.29 (deploy z `main` po pushu).
- CZEKA NA CZŁOWIEKA: (1) wypchnąć i scalić v1.31 do `main` (deploy)? — rekomendacja: tak. (2) zakres następnej partii z `AUDYT-2026-12-16.md` — rekomendacja: małe i istotne A12, A13, A14, A18, C1, C3, D3, D4 jako v1.32 (1 sesja); średnie A15, A16, A17, D5 osobno; C2 (niesprawdzone), C4, C5, D6–D9 i propozycje P później.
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
| D23 | Zdjęcia > 16 MP: zostaje pomniejszenie do ~16 MP przy edycji, nie trzymamy oryginału 48 MP (A19 nie robimy) | człowiek 2026-12-16: „4. A” |

## Cel i środowisko
PWA klient-only (React 18 + Vite 8, localStorage + IndexedDB), deploy GitHub Actions (Node 24) → Pages po pushu do `main`.
Dokumentacja: `APLIKACJA.md` (§4 „Ochrona przed utratą danych”, §12 wersje). Testy: `npm run build` + `npm run test:e2e` (Playwright, testuje `dist` — najpierw build).
Porównanie PDF: `PDF_DUMP_DIR=<katalog> npm run test:e2e` przed i po zmianie, potem tekst + render stron (skrypt jednorazowy, poza repo).
Audyt v1.29: `AUDYT-2026-12-16.md` (lista poprawek, pakiety A–D). Wykonane decyzje: `docs/DECYZJE.md`.

## Kolejne partie
- po odpowiedzi człowieka: v1.32 = wybrane pozycje A12–A18 / C / D3–D9, test E2E na każdą (D2) | model: Opus high

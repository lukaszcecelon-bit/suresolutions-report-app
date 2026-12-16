# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: wdrożenie całego zakresu D20 (A1–A11, B1–B6, audyt-D1, audyt-D2) w JEDNEJ sesji bez progu kontekstu (D24) | model: Opus high | Codex: brak (każda poprawka z testem E2E — w wątku)
Postęp: audyt 2/2 partii (zamknięty); wdrożenie 0/19 poprawek (zakres D20)

## Stan (2026-12-16, audyt v1.29, partia 2)
- Audyt zamknięty: `AUDYT-2026-12-16.md` → „Lista poprawek do decyzji”, pakiety A (zdjęcia), B (przenoszenie), C (PDF), D (formularze), każda pozycja z werdyktem, wagą i kosztem.
- H1 częściowo (PDF z jednej karty ma strzałkę; prawdziwy problem to brak wskaźnika zapisu i podwójne „Zapisz” = A2), H2 potwierdzona (A6), H3 obalona.
- 37 znalezisk Codexa: 29 potwierdzonych, 5 częściowo, Z37 obalone, Z27 i Z34 niesprawdzone. Krytyczne i tanie: A1 kadr kasuje adnotacje, A2, A3 (=Z1, łamie D9), D1 SAT/FAT domyślnie „zaliczony/przyjęty”.
- Człowiek odpowiedział na 4 pytania (zakres, SAT/FAT, powód zatrzymania, 48 MP) → D20–D23; dyspozycja wykonania całości w jednej sesji → D24. Uwaga na nazwy: „audyt-D1/D2” to pozycje pakietu D z listy audytu, nie decyzje D1/D2 z tabeli niżej.
- Wersje: v1.30 = pakiet A + audyt-D1 + audyt-D2, v1.31 = pakiet B; bump (D1) i commit po każdym zamkniętym pakiecie, test E2E na każdą poprawkę (D2).
- Kod bez zmian, v1.29 na produkcji. Weryfikacja tylko odczytem kodu — odtworzenie testem to część D2 przy każdej poprawce. Poza Gitem: notatki SharePoint (4 pliki .md) i `.claude/` (D3).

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
| D20 | Zakres wdrożenia z audytu: pakiet A (A1–A11), pakiet B (B1–B6), audyt-D1 (SAT/FAT), audyt-D2 (powód zatrzymania); pakiet C i reszta D później | człowiek 2026-12-16: „1. Opcja B” |
| D21 | SAT/FAT: nowy test i wynik odbioru startują jako „nie oceniono”; nieocenione = ostrzeżenie „mimo to” (NIE brak krytyczny), w PDF „nie oceniono”; stare raporty bez zmian | człowiek 2026-12-16: „2. Ostrzeżenie” |
| D22 | Powód zatrzymania: pusty na starcie i wymagany — „Zapisz i wznów” nie przejdzie bez wyboru | człowiek 2026-12-16: „3. A” |
| D23 | Zdjęcia > 16 MP: zostaje pomniejszenie do ~16 MP przy edycji, nie trzymamy oryginału 48 MP (A19 nie robimy) | człowiek 2026-12-16: „4. A” |
| D24 | DYSPOZYCJA (zakres: następna sesja, zadanie D20): wykonać wszystkie poprawki D20 w jednej sesji bez progu kontekstu (`Get-KontekstClaude` bez progu); commit po każdym pakiecie nadal obowiązuje; model Opus high | człowiek 2026-12-16: „w nowej sesji niezależnie od wielkości kontekstu masz wykonać wszystkie zadania […] Wszystko lecimy na Opus High” |

## Cel i środowisko
PWA klient-only (React 18 + Vite 8, localStorage + IndexedDB), deploy GitHub Actions (Node 24) → Pages po pushu do `main`.
Dokumentacja: `APLIKACJA.md` (§4 „Ochrona przed utratą danych”). Testy: `npm run build` + `npm run test:e2e` (Playwright, testuje `dist` — najpierw build).
Porównanie PDF: `PDF_DUMP_DIR=<katalog> npm run test:e2e` przed i po zmianie, potem tekst + render stron (skrypt jednorazowy, poza repo).
Status przeglądu: `PRZEGLAD-2026-11-30.md`. Wykonane decyzje: `docs/DECYZJE.md`.

## Kolejne partie
- kolejność w sesji D24: A1–A6 + audyt-D1 + audyt-D2 → A7–A11 → bump v1.30, commit → B1 (najpierw krótki projekt: wymiary układu `shapes` zapisane przy pozycji, skalowanie przy otwarciu) → B2–B6 → bump v1.31, commit | model: Opus high
- potem: pakiet C i reszta pakietu D z listy audytu (do decyzji człowieka) | model: Opus high

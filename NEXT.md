# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: v1.34 = A17 (pamięć płócien w edytorze na iPhonie) + D5 (układ na telefonie: pasek górny, tabela zatrzymań, przycisk zatrzymania, klient na karcie listy) | model: Opus high | Codex: brak (każda poprawka z testem E2E — w wątku)
Postęp: zakres D25 10/12 poprawek (v1.33); zostają A17, D5

## Stan (2026-12-16, partia 5)
- v1.33 (commit „Partia 5”): A16 `MediaUploader` oddaje zmiany jako funkcje, rodzic stosuje je do najnowszego rekordu po id (`resolveUpdate` w `useReportForm.js`, `useListField.updateMedia`); zatrzymanie ma `id` od otwarcia, zdjęcia wczytane po „Zapisz i wznów” trafiają do zapisanego zatrzymania (`patchStopMedia`). A15 zapis adnotacji pod nowe id w jednej transakcji (`putPhotoVersion` w `imageStore.js`), stare pliki → `queueMediaDelete`, błąd nic nie zmienia i zostawia edytor otwarty.
- Bramki: build OK, E2E 93/93 (pierwszy przebieg 92/93: A9 czytał eksport pod starym `originalId` — poprawiony test, nie kod). 3 nowe testy, każdy pada na v1.32 (sprawdzone na buildzie v1.32). P5, A14, A9 czytają pliki pod nowymi id.
- Decyzje wykonawcy: A15 — przy pierwszej adnotacji bez kadru czystą bazą zostaje dotychczasowy oryginał (bez kopii); A16 — zdjęcia wczytane do anulowanego zatrzymania albo usuniętej pozycji nie trafiają nigdzie (pliki sprząta `sweepOrphanedMedia` po 7 dniach); zatrzymanie otwarte przed v1.33 (bez `id`) wiąże się po braku id.
- v1.33 na produkcji: `main` = 37ca4bd (fast-forward z `fix/partia-2-pdf-data`, człowiek 2026-12-16: „Wypchnij na main”), deploy OK, strona serwuje v1.33; na iPhonie v1.31–v1.33 niesprawdzone.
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
- później (D25): C2, C4, C5, D6–D9 i propozycje P z audytu — wybór człowieka

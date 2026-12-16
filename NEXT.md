# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: audyt cz. 2 — kod silnika zdjęć (H1–H3) + scalenie z raportem Codexa → lista poprawek do decyzji | model: Opus high | Codex: gpt-6.3-astra max odczyt (raport z partii 1)
Postęp: 1/2 partii audytu (ekrany obejrzane; kod silnika i scalenie zostają)

## Stan (2026-12-16, audyt v1.29, partia 1)
- Nowy temat od człowieka: audyt całej aplikacji, łatwość obsługi, silnik edycji zdjęć i jego ulepszenie.
- Ekrany obejrzane na żywo (iPhone 375×812, dane syntetyczne): 12 potwierdzonych uwag E1–E12 + hipotezy H1–H3 → `AUDYT-2026-12-16.md`.
- Najważniejsze do sprawdzenia: H1 — zapis adnotacji na zdjęciu 12 Mpx jest wolny/asynchroniczny; PDF otwarty zaraz po „Zapisz” był bez strzałki.
- Codex `gpt-6.3-astra` max, wyciąg 73 plików `src` (~185k tok.), uruchomiony 2026-12-16 ~10:40 → wynik ma trafić do `docs/AUDYT-2026-12-16-codex.md`; brak pliku = przebieg nie skończył się w partii 1 (katalog roboczy w scratchpadzie sesji, nietrwały — wtedy uruchomić ponownie briefem `docs/AUDYT-2026-12-16-codex-brief.md` + wyciąg całego `src` bez fontów).
- Kod bez zmian, v1.29 na produkcji. Poza Gitem: notatki SharePoint (4 pliki .md) i `.claude/` (D3).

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

## Cel i środowisko
PWA klient-only (React 18 + Vite 8, localStorage + IndexedDB), deploy GitHub Actions (Node 24) → Pages po pushu do `main`.
Dokumentacja: `APLIKACJA.md` (§4 „Ochrona przed utratą danych”). Testy: `npm run build` + `npm run test:e2e` (Playwright, testuje `dist` — najpierw build).
Porównanie PDF: `PDF_DUMP_DIR=<katalog> npm run test:e2e` przed i po zmianie, potem tekst + render stron (skrypt jednorazowy, poza repo).
Status przeglądu: `PRZEGLAD-2026-11-30.md`. Wykonane decyzje: `docs/DECYZJE.md`.

## Kolejne partie
- audyt cz. 2 (wyżej) — wynik: jedna lista poprawek z wagą i kosztem, pytanie do człowieka, co do v1.30 | model: Opus high
- wdrożenie wybranych poprawek (v1.30, D1 + D2) | model: Sonnet high

# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: brak zaplanowanej — temat wybiera człowiek (propozycje w „Kolejne partie”) | model: —

## Stan (2026-12-16, partie 6a–6d: zero zgłoszeń `npm audit`, v1.29)
- 6a pdf.js 3→6, build `legacy` przez `src/utils/pdfjs.js` (v1.28); import z PDF: `getAttachments()` daje `Map`, treść przez `getAttachmentContent(id)`. 6b SheetJS 0.20.3 z CDN + `overrides` workbox-build → glob 15 (v1.29). 6c CI na Node 24. 6d `npm update` (jszip 3.10.2, Playwright 1.66).
- Bramki: `npm ci` OK, build OK (precache 26 plików, lista bez zmian), E2E 61/61 (nowe strażniki: wersja pdf.js + tylko `legacy`, xlsx z CDN ≥ 0.20.2), 14 PDF przed/po 6d: tekst i strony identyczne, render różny tylko w stopce (czas) i zdjęciach testów z losowym szumem. `npm audit`: 0.
- Wdrożone 2026-12-16 za zgodą człowieka („Tak, wypchnij”): Actions run 49760963958 success (Node 24, E2E 61/61 na CI, deploy); adres produkcyjny serwuje v1.29.
- Nie sprawdzone: podgląd i import PDF (pdf.js `legacy`) na prawdziwym iPhonie — testy tylko na Chromium.
- Z przeglądu `PRZEGLAD-2026-11-30.md` nic nie zostało poza P7/P9 (D8: nie robimy).
- Dyspozycja człowieka 2026-12-16: „kompleksowo wszystkie zadania, chcę być na "zero" … Nie zważaj na limit kontekstu!” — zakres: ta sesja.
- Poza Gitem od dawna: notatki SharePoint (4 pliki .md) i `.claude/`, nie ruszane (D3).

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

## Cel i środowisko
PWA klient-only (React 18 + Vite 8, localStorage + IndexedDB), deploy GitHub Actions (Node 24) → Pages po pushu do `main`.
Dokumentacja: `APLIKACJA.md` (§4 „Ochrona przed utratą danych”). Testy: `npm run build` + `npm run test:e2e` (Playwright, testuje `dist` — najpierw build).
Porównanie PDF: `PDF_DUMP_DIR=<katalog> npm run test:e2e` przed i po zmianie, potem tekst + render stron (skrypt jednorazowy, poza repo).
Status przeglądu: `PRZEGLAD-2026-11-30.md`. Wykonane decyzje: `docs/DECYZJE.md`.

## Kolejne partie
- Ręcznie na iPhonie: podgląd PDF i import raportu z PDF w v1.29 (człowiek; błąd → partia naprawcza) | model: Sonnet medium
- Opcjonalnie, tylko na życzenie (bez luk, obecne wersje wspierane): React 19, Tailwind 4, `@vitejs/plugin-react` 6 | model: Opus high
- Odpięcie `ubuntu-24.04` w `deploy.yml`, jeśli Playwright 1.66 ma Chromium na ubuntu 26.04 (sprawdza tylko CI) | model: Sonnet medium

# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: brak zaplanowanej — temat wybiera człowiek (propozycje w „Kolejne partie”) | model: —

## Stan (2026-12-16, partie 5f–5h: zależności, v1.27)
- 5f `npm audit fix`; 5g jsPDF 2→4 + autotable 3→5; 5h Vite 5→8 (rolldown, `codeSplitting.groups`) + plugin-react 5.2 + vite-plugin-pwa 2 + sharp 0.35. npm audit: 28 → 9 (krytyczne 3 → 1).
- Bramki: build OK, E2E 60/60 (nowy test startu offline — sprawdzony: pada na starym wzorcu grupy `pdfjs`), 14 PDF przed/po: tekst i strony identyczne, domknięcie precache 11 plików / 0 braków, `npm run dev` OK.
- Wdrożenie jednym pushem 5f–5h do `main` za dyspozycją człowieka 2026-12-16 („push jeden ale większy”); Actions run 49752759332 success (build, E2E na CI, deploy); adres produkcyjny serwuje v1.27.
- Zostaje 9: `pdfjs-dist` + `tar`/`rimraf`/`@mapbox/node-pre-gyp` (opcjonalne `canvas` z pdf.js 3, D14); `workbox-build`/`glob`/`minimatch`/`vite-plugin-pwa` (upstream Workbox, tylko build); `xlsx` (npm bez poprawki; aplikacja tylko zapisuje).
- Porównanie PDF: `PDF_DUMP_DIR=<katalog> npm run test:e2e` przed i po zmianie, potem porównanie tekstu i renderu stron (skrypt jednorazowy, poza repo).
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
- pdf.js 3→6 (D14: osobna partia; worker `.mjs`, wymagania przeglądarek telefonów) — zdejmuje 5 z 9 zgłoszeń | model: Opus high
- CI: Node 20 → 22 w `deploy.yml` (Node 20 bez wsparcia od 2026-04) | model: Sonnet medium
- `xlsx` z CDN SheetJS (0.20.x, poprawki tylko poza npm) albo inna biblioteka zapisu XLSX | model: Sonnet high
- Inny temat — przed propozycją `PRZEGLAD-2026-11-30.md` i `git log -S` | model: —

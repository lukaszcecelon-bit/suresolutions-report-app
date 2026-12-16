# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: jspdf 4 + autotable 5, potem vite 8, jeden push na końcu | model: Opus high
Dyspozycja (człowiek 2026-12-16, ta sesja): „najpierw wykonaj WSZYSTKO co zaplanowałeś na kolejne partie, tak żeby zrobić push jeden ale większy” — kilka wyników w sesji, bez progu kontekstu; commit po każdym wyniku.

## Stan (2026-12-16, partia 5f: npm audit fix)
- `npm audit fix` bez `--force`: zgłoszenia 28 → 15 (krytyczne 3 → 2). Zmienił tylko `package-lock.json` (też pole wersji 0.44 → 1.26.0); kod i `package.json` bez zmian, więc bez bumpu wersji (D1 dotyczy kodu).
- Bramki: build OK, E2E 59/59. Commit lokalny, **niewypchnięty** — push do `main` = wdrożenie, czeka na zgodę człowieka.
- Zostaje 15, wszystkie wymagają wersji głównej albo nie mają poprawki: `jspdf` 2→4 (+`dompurify`, ścieżka `.html()` — aplikacja jej nie używa), `jspdf-autotable` 3→5, `vite` 5→8 (+`esbuild`, tylko build/dev), `vite-plugin-pwa`/`workbox-build`/`glob`/`minimatch`, `sharp` (dev), `pdfjs-dist` (D14), `xlsx` (brak poprawki; aplikacja tylko zapisuje, luki dotyczą parsowania).
- `tar`/`rimraf`/`@mapbox/node-pre-gyp` — przez opcjonalne `canvas` z `pdfjs-dist` 3.x (Node, nie instaluje się tu, nie trafia do paczki); zejdą z D14.
- Produkcja nadal v1.26 (Actions run 49744998208). Poza Gitem od dawna: notatki SharePoint (4 pliki .md) i `.claude/`, nie ruszane.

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
- Wdrożenie lockfile’a z 5f (push do `main` + Actions + sprawdzenie adresu) — tylko za zgodą człowieka | model: Sonnet medium
- `jspdf` 2→4 + `jspdf-autotable` 3→5 (krytyczne w paczce); ryzyko regresji PDF — porównanie wyjść `pdf-parse` przed/po | model: Opus high
- `vite` 5→8 + `@vitejs/plugin-react` + `vite-plugin-pwa` (tylko narzędzia build/dev) | model: Sonnet high
- Inny temat — przed propozycją `PRZEGLAD-2026-11-30.md` i `git log -S` | model: —

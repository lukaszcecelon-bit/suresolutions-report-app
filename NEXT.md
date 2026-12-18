# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: render strony PDF z legendą (oględziny); potem decyzja człowieka o dalszym zakresie | model: Sonnet medium | Codex: brak (oględziny — w wątku)
Postęp: zakres D27 13/13 pozycji audytu (v1.36–v1.42), wszystkie na produkcji

## Stan (2026-12-18, partia 15)
- v1.42 na produkcji (push do `main` 2026-12-18 za zgodą człowieka). Pierwszy przebieg CI padł na P6+Z35 (7 narzędzi nie mieściło się na 375 px z czcionką Linuksa) → podpis „Prostokąt” → „Ramka” (c1dc40a, wersja bez zmiany, bo v1.42 nie była wydana); drugi przebieg OK.
- P2 (D33): narzędzie „① Numer” w edytorze zdjęcia — kółko z numerem + opis do legendy; w załączniku PDF pod zdjęciem legenda „N. opis”. Numeracja z kolejności (`src/utils/photoMarkers.js`).
- Testy: nowy E2E P2 (usunięcie/cofnij/ponów, ponowna edycja, tekst legendy w PDF) przechodzi; pełny zestaw 117/117, build OK. Pasek narzędzi obejrzany na 375 px (7 narzędzi się mieści).
- Nie sprawdzone wzrokowo: wygląd legendy na stronie PDF (render strony) — partia zamknięta progiem kontekstu; tekst legendy pilnuje test.
- Otwarte: na iPhonie v1.31–v1.42 niesprawdzone (VoiceOver, pasek edytora, udostępnianie z podglądu, znaczniki). Okna PdfPreview, LoadingOverlay, Reports, CommissioningReport bez `useModalFocus` — poza Z34.
- Otwarte (świadomie): notki „niedostępne” na stronie z nagłówkiem załącznika zabierają miejsce — przy brakach drugie zdjęcie może przejść na następną stronę.
- Otwarte z D6 (poza Z9, do decyzji): logo w nagłówku i „wstecz” przeglądarki wychodzą bez bramki zapisu.
- Opisy: `AUDYT-2026-12-16.md`, propozycje P — `docs/AUDYT-2026-12-16-codex.md`. Poza Gitem: notatki SharePoint (4 pliki .md) i `.claude/` (D3).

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
| D29 | Załącznik zdjęć PDF: zawsze 2 na stronę, bez ustawienia „1 albo 2” | człowiek 2026-12-16: „Zawsze 2” (wariant z opcją w Ustawieniach odrzucony) |
| D30 | Escape w edytorze zdjęcia nie zamyka edytora: kadr → rysowanie, zaznaczenie → brak; zamyka tylko „Anuluj”/„Zapisz”. Inne okna: Escape = zamknij (import — nie w trakcie wczytywania/importu) | „Anuluj” porzuca adnotacje bez pytania; domyślne wykonawcy v1.39 |
| D31 | Zatrzymanie na żywo: „Maszyna ruszyła” nie wymaga powodu; powód nadal wymagany przy zapisie; „Zapisz i wznów” bez wcześniejszego „Maszyna ruszyła” = koniec w chwili zapisu (jak dawniej); faza `stopped` z `activeStop.endAt` = maszyna pracuje, czeka opis | koniec przestoju ma być chwilą ruszenia, nie zapisu; domyślne wykonawcy v1.40 |
| D32 | Podgląd PDF pamięta wersję raportu (`source`); „aktualny” = to samo odniesienie `report`. Nieaktualny → tylko odświeżenie, bez wysyłki. Ostrzeżenie o brakujących zdjęciach tylko przy otwarciu podglądu, nie drugi raz przy wysyłce | wychodzi to, co obejrzane; raport zmienia się wyłącznie przez setReport; domyślne wykonawcy v1.41 |
| D28 | Obwódka P7 tylko dla kształtów z polem `o` (px obrazu); kształty sprzed v1.37 bez obwódki; nowe domyślnie „Cienka”; kolor obwódki = biały albo ciemny, ten z większym kontrastem do koloru kształtu; tekst zostaje z własnym obrysem | ponowny zapis starego zdjęcia nie może zmienić jego wyglądu; szczegóły — domyślne wykonawcy |
| D33 | Znacznik P2: numer nie jest zapisany — wynika z kolejności znaczników na liście kształtów; legenda w PDF tylko dla znaczników z opisem; opis jednolinijkowy; wielkość z „Grubości”, pierścień z „Obwódki” | numeracja zawsze ciągła po usunięciu/cofnięciu, obraz i legenda liczą ją z tej samej listy; domyślne wykonawcy v1.42 |

## Cel i środowisko
PWA klient-only (React 18 + Vite 8, localStorage + IndexedDB), deploy GitHub Actions (Node 24) → Pages po pushu do `main`.
Dokumentacja: `APLIKACJA.md` (§4 „Ochrona przed utratą danych”, §12 wersje). Testy: `npm run build` + `npm run test:e2e` (Playwright, testuje `dist` — najpierw build).
Porównanie PDF: `PDF_DUMP_DIR=<katalog> npm run test:e2e` przed i po zmianie, potem tekst + render stron (skrypt jednorazowy, poza repo).
Audyt v1.29: `AUDYT-2026-12-16.md` (lista poprawek, pakiety A–D). Wykonane decyzje: `docs/DECYZJE.md`.

## Kolejne partie
- Zakres D27 zamknięty → do decyzji człowieka: sprawdzenie na iPhonie v1.31+, otwarte z D6 (logo, „wstecz”) | model: —

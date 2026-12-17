# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: v1.42 — P2: numerowane znaczniki z legendą (D27) | model: Opus high | Codex: brak (każda poprawka z testem E2E — w wątku)
Postęp: zakres D27 12/13 pozycji audytu (v1.36: C2, audyt-D6, -D7, -D8; v1.37: C5, E6, P7; v1.38: C4; v1.39: audyt-D9, P6; v1.40: P14; v1.41: P13)

## Stan (2026-12-17, partia 14)
- v1.41 zacommitowana na `fix/partia-2-pdf-data`, NIE na produkcji (produkcja = v1.40, `main` = efee19a). Deploy (push do `main`) — za zgodą człowieka.
- P13 (D32): „Udostępnij”/„Pobierz” w oknie podglądu wysyłają zapamiętany plik podglądu (`sharePreview`/`downloadPreview` w `useReportPage`), z bramką braków; raport zmieniony od podglądu (`previewStale`) → baner „podgląd nieaktualny”, przycisk „↻ Odśwież podgląd” buduje go od nowa, nic nie wychodzi.
- Testy: 2 nowe E2E P13 (na v1.40 padają: ponowne generowanie daje inny skrót pliku; brak banera). Pełny zestaw 116/116, build OK. Baner obejrzany w podglądzie 375 px (tryb ciemny).
- Otwarte: na iPhonie v1.31–v1.41 niesprawdzone (w tym udostępnianie z podglądu bez ponownego generowania) (VoiceOver, pasek edytora). Pozostałe okna (PdfPreview, LoadingOverlay, Reports, CommissioningReport — w tym okno zatrzymania) bez `useModalFocus` — poza Z34.
- Otwarte (świadomie): notki „niedostępne” na stronie z nagłówkiem załącznika PDF zabierają miejsce — przy brakach drugie zdjęcie może przejść na następną stronę.
- Otwarte z D6 (poza Z9, do decyzji): logo w nagłówku i „wstecz” przeglądarki wychodzą bez bramki zapisu — przy konflikcie kart edycja nadal ginie tą drogą.
- Opisy: `AUDYT-2026-12-16.md` (pakiety C, D); propozycje P — `docs/AUDYT-2026-12-16-codex.md` (wpisy `id: P2/P6/P13/P14`).
- Nazwy: P7 z D8 to inny przegląd (pamięć podglądu PDF); P7 z D27 = obwódka kształtów (zrobione). Pozycje audytu D6–D9 piszemy „audyt-D6…”, żeby nie myliły się z decyzjami.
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
| D27 | Zakres po D25 = cała reszta audytu, kolejność błędy → drobne → średnie: v1.36 C2, audyt-D6, -D7, -D8; v1.37 C5, reszta E6, P7; v1.38 C4; v1.39 audyt-D9 + P6; potem P14, P13, P2 — każda osobno | człowiek 2026-12-16: zaznaczył wszystkie 4 grupy; podział na partie i kolejność — domyślne wykonawcy |
| D23 | Zdjęcia > 16 MP: zostaje pomniejszenie do ~16 MP przy edycji, nie trzymamy oryginału 48 MP (A19 nie robimy) | człowiek 2026-12-16: „4. A” |
| D29 | Załącznik zdjęć PDF: zawsze 2 na stronę, bez ustawienia „1 albo 2” | człowiek 2026-12-16: „Zawsze 2” (wariant z opcją w Ustawieniach odrzucony) |
| D30 | Escape w edytorze zdjęcia nie zamyka edytora: kadr → rysowanie, zaznaczenie → brak; zamyka tylko „Anuluj”/„Zapisz”. Inne okna: Escape = zamknij (import — nie w trakcie wczytywania/importu) | „Anuluj” porzuca adnotacje bez pytania; domyślne wykonawcy v1.39 |
| D31 | Zatrzymanie na żywo: „Maszyna ruszyła” nie wymaga powodu; powód nadal wymagany przy zapisie; „Zapisz i wznów” bez wcześniejszego „Maszyna ruszyła” = koniec w chwili zapisu (jak dawniej); faza `stopped` z `activeStop.endAt` = maszyna pracuje, czeka opis | koniec przestoju ma być chwilą ruszenia, nie zapisu; domyślne wykonawcy v1.40 |
| D32 | Podgląd PDF pamięta wersję raportu (`source`); „aktualny” = to samo odniesienie `report`. Nieaktualny → tylko odświeżenie, bez wysyłki. Ostrzeżenie o brakujących zdjęciach tylko przy otwarciu podglądu, nie drugi raz przy wysyłce | wychodzi to, co obejrzane; raport zmienia się wyłącznie przez setReport; domyślne wykonawcy v1.41 |
| D28 | Obwódka P7 tylko dla kształtów z polem `o` (px obrazu); kształty sprzed v1.37 bez obwódki; nowe domyślnie „Cienka”; kolor obwódki = biały albo ciemny, ten z większym kontrastem do koloru kształtu; tekst zostaje z własnym obrysem | ponowny zapis starego zdjęcia nie może zmienić jego wyglądu; szczegóły — domyślne wykonawcy |

## Cel i środowisko
PWA klient-only (React 18 + Vite 8, localStorage + IndexedDB), deploy GitHub Actions (Node 24) → Pages po pushu do `main`.
Dokumentacja: `APLIKACJA.md` (§4 „Ochrona przed utratą danych”, §12 wersje). Testy: `npm run build` + `npm run test:e2e` (Playwright, testuje `dist` — najpierw build).
Porównanie PDF: `PDF_DUMP_DIR=<katalog> npm run test:e2e` przed i po zmianie, potem tekst + render stron (skrypt jednorazowy, poza repo).
Audyt v1.29: `AUDYT-2026-12-16.md` (lista poprawek, pakiety A–D). Wykonane decyzje: `docs/DECYZJE.md`.

## Kolejne partie
- Po v1.42 zakres D27 zamknięty → do decyzji człowieka: sprawdzenie na iPhonie v1.31+, otwarte z D6 (logo, „wstecz”) | model: —

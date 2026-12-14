# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: ticket — przycisk „📨 Wyślij do konstrukcji” (adres w Ustawieniach, kopiowany do schowka; desktop: mailto z adresatem), reszta akcji pod „Więcej opcji”; potem wysyłka zbiorcza ticketów z dnia + skrót PWA „Nowy ticket” | model: Opus medium | Codex: brak (zmiana UI w 2–3 plikach)
Postęp: szybki ticket — 1/3 etapów (punkty ✔, wysyłka do konstrukcji, wysyłka zbiorcza + skrót PWA); przegląd 2026-11-30 sekcja 5: 0/4

## Stan (2026-12-14, partia v1.21 — szybki ticket z punktami)
- Nowe zadanie człowieka 2026-12-14: monterom za dużo klikania w tickecie z montażu; „szybki ticket mógł być budowany z kilku rzeczy do zrobienia”, „sposób udostępniania … uciążliwy”.
- Produkcja = `main` = `fix/partia-2-pdf-data` = v1.21 (`70c2440`). Zgoda człowieka 2026-12-14: „Tak, wdrażaj”. Workflow Pages: success; index → `index-CBrhDGwo.js` zawiera `v1.21`.
- v1.21: ticket = `points[]` (zdjęcie + opis głosem + istotność), etap domyślnie „Montaż”, ostatnie projekty jako przyciski, kategoria jako przyciski, szczegóły zwinięte i opcjonalne; PDF z tabelą punktów; rejestr XLSX wiersz = punkt („#1”, „#2”); stare tickety czytane przez `lessonPoints()`.
- Build OK; `test:e2e` 56/56 (nowy test „szybki ticket”; stary test ticketu w dawnym formacie przechodzi = zgodność).
- Sprawdzone w podglądzie 375 px: układ punktu i zwinięte szczegóły. Niesprawdzone na telefonie: aparat i mikrofon w punkcie.
- Sekcja 5a przeglądu (`pdfjs-dist` CVE) przesunięta za ticket — w kolejce niżej.
- Poza Gitem od dawna: notatki SharePoint (4 pliki .md) i `.claude/` — nie ruszane.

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
| D10 | Ticket z montażu = lista punktów; wymagany tylko nr projektu + 1 punkt z opisem lub zdjęciem; w rejestrze XLSX wiersz = punkt | człowiek 2026-12-14: „Punkt = osobny wiersz” |
| D11 | Wysyłka ticketów bez serwera (D3 nadal), jeden odbiorca: adres skrzynki / kanału Teams w Ustawieniach, nie w kodzie (repo publiczne) | człowiek 2026-12-14: „Bez serwera, teraz”, „Jeden adres / kanał” |

## Cel i środowisko
PWA klient-only (React 18 + Vite, localStorage + IndexedDB), deploy GitHub Actions → Pages po pushu do `main`.
Dokumentacja: `APLIKACJA.md` (§4 „Ochrona przed utratą danych”). Testy: `npm run build` + `npm run test:e2e` (Playwright, testuje `dist` — najpierw build).
Status przeglądu: `PRZEGLAD-2026-11-30.md` (✔ = zrobione; przed propozycją tematu sprawdź `git log -S` w kodzie).

Wykonane decyzje: `docs/DECYZJE.md`.

## Kolejne partie
- Ticket: wysyłka zbiorcza (wszystkie tickety z dnia jednym PDF) + skrót PWA „Nowy ticket” w manifeście | model: Opus medium
- Sekcja 5a: `pdfjs-dist` (CVE-2024-4367: podnieść albo `isEvalSupported: false`) + `npm audit --omit=dev` | model: Opus medium
- Sekcja 5b: `DEPLOY.md` do stanu z kontem GitHub i Pages | model: Sonnet medium
- Sekcja 5c: przegląd luk w testach (import z konfliktem, pełna pamięć, usuwanie, północ) — dopisać tylko brakujące | model: Opus medium
- Sekcja 5d: wspólny szkielet 6 formularzy — najpierw partia „-0” z planem (`szkielet_plan.md`), kod bez zmian | model: Opus high

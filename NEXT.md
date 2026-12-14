# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: ticket — wysyłka zbiorcza (wszystkie tickety z dnia jednym PDF, przez okno udostępniania / mail jak „Wyślij do konstruktora”) + skrót PWA „Nowy ticket” w manifeście | model: Opus medium | Codex: brak (zmiana UI w 2–3 plikach)
Postęp: szybki ticket — 2/3 etapów (punkty ✔, „Wyślij do konstruktora” ✔, wysyłka zbiorcza + skrót PWA); przegląd 2026-11-30 sekcja 5: 0/4

## Stan (2026-12-14, partia v1.23 — „Wyślij do konstruktora”, adres zamrożony)
- Produkcja = `main` = v1.21 (`70c2440`). v1.22 + v1.23 zacommitowane na `fix/partia-2-pdf-data`, NIE wdrożone — wdrożenie (merge do `main` + push) czeka na zgodę człowieka.
- v1.23: pasek ticketu = „📨 Wyślij do konstruktora” + „Zapisz i wyjdź”, reszta pod „Więcej opcji”. `sendTicket` = `mailPdf()` z tematem „Ticket z montażu <nr>”: z udostępnianiem PDF do okna udostępniania, bez — pobranie + `mailto:?subject=…`. Adres konstrukcji w Ustawieniach (v1.22) usunięty na polecenie człowieka — kod w `daec1df`.
- Build OK; `test:e2e` 58/58 (2 testy „ticket: Wyślij do konstruktora” v1.23; 2 stare testy ticketu rozwijają „Więcej opcji”).
- Podgląd 375 px sprawdzony na v1.22 (układ ten sam, inna etykieta). Niesprawdzone na telefonie: okno udostępniania (iOS/Teams), aparat i mikrofon w punkcie.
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
| D12 | Wysyłka ticketów bez serwera (D3 nadal); stały adres konstrukcji w Ustawieniach zamrożony — adresata wybiera monter w poczcie/Teams; przycisk „Wyślij do konstruktora” | człowiek 2026-12-14: „ten adres konstrukcji w ustawieniach narazie zamrażamy”, „niech kafelek ma nazwę Wyślij do konstruktora” |

## Cel i środowisko
PWA klient-only (React 18 + Vite, localStorage + IndexedDB), deploy GitHub Actions → Pages po pushu do `main`.
Dokumentacja: `APLIKACJA.md` (§4 „Ochrona przed utratą danych”). Testy: `npm run build` + `npm run test:e2e` (Playwright, testuje `dist` — najpierw build).
Status przeglądu: `PRZEGLAD-2026-11-30.md` (✔ = zrobione; przed propozycją tematu sprawdź `git log -S` w kodzie).

Wykonane decyzje: `docs/DECYZJE.md`.

## Kolejne partie
- Sekcja 5a: `pdfjs-dist` (CVE-2024-4367: podnieść albo `isEvalSupported: false`) + `npm audit --omit=dev` | model: Opus medium
- Sekcja 5b: `DEPLOY.md` do stanu z kontem GitHub i Pages | model: Sonnet medium
- Sekcja 5c: przegląd luk w testach (import z konfliktem, pełna pamięć, usuwanie, północ) — dopisać tylko brakujące | model: Opus medium
- Sekcja 5d: wspólny szkielet 6 formularzy — najpierw partia „-0” z planem (`szkielet_plan.md`), kod bez zmian | model: Opus high

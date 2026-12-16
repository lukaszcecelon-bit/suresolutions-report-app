# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: sekcja 5b — `DEPLOY.md` do stanu z kontem GitHub i Pages | model: Sonnet medium
Postęp: przegląd 2026-11-30 sekcja 5: 1/4

## Stan (2026-12-16, partia v1.25 — sekcja 5a: pdf.js bez eval)
- Produkcja = `main` = v1.25 (`3364704`), wdrożone 2026-12-16 za zgodą człowieka („ok, wdróż v1.25”); deploy Pages OK, bundel na produkcji ma v1.25. `fix/partia-2-pdf-data` = `main`.
- Oba `getDocument` (`PdfPreview.jsx`, `pdfAttachment.js`) mają `isEvalSupported: false` (CVE-2024-4367); nowy test E2E pilnuje każdego wywołania w `src`.
- Build OK; `test:e2e` 56/56 (w tym podgląd PDF i wczytanie danych z PDF).
- `npm audit --omit=dev`: 11 zgłoszeń, rozpisane w `PRZEGLAD-2026-11-30.md` §5 (✔ v1.25). Do paczki w przeglądarce trafiają tylko `pdfjs-dist` (obejście w kodzie), `dompurify` przez `jspdf` (nieużywane `doc.html()`) i `xlsx` (tylko zapis).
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
| D13 | Moduły testów prototypu, ticketu z montażu i reklamacji usunięte na stałe — nie przywracać. Stare raporty tych typów nie są kasowane (ukryte, w backupie); import je pomija | człowiek 2026-12-16: „to decyzja ostateczna, wykonaj”; nieskasowanie danych — domyślne zabezpieczenie wykonawcy |

## Cel i środowisko
PWA klient-only (React 18 + Vite, localStorage + IndexedDB), deploy GitHub Actions → Pages po pushu do `main`.
Dokumentacja: `APLIKACJA.md` (§4 „Ochrona przed utratą danych”). Testy: `npm run build` + `npm run test:e2e` (Playwright, testuje `dist` — najpierw build).
Status przeglądu: `PRZEGLAD-2026-11-30.md` (✔ = zrobione; przed propozycją tematu sprawdź `git log -S` w kodzie).

Wykonane decyzje: `docs/DECYZJE.md`.

## Kolejne partie
- Sekcja 5c: przegląd luk w testach (import z konfliktem, pełna pamięć, usuwanie, północ) — dopisać tylko brakujące | model: Opus medium
- Sekcja 5d: wspólny szkielet 3 formularzy — najpierw partia „-0” z planem (`szkielet_plan.md`), kod bez zmian | model: Opus high
- Opcjonalnie: `npm audit fix` (bez `--force`) dla `tar`/`glob`/`semver`/`brace-expansion` + build + E2E | model: Sonnet medium

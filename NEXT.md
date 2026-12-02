# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: sekcja 5a przeglądu — `pdfjs-dist` (CVE-2024-4367: podnieść albo `isEvalSupported: false`) + `npm audit --omit=dev` | model: Opus medium | Codex: brak (mała zmiana)
Postęp: przegląd 2026-11-30 — sekcje 1–4 zamknięte (29/31 ✔, P7 i P9 odrzucone, D8); sekcja 5: 0/4 punktów

## Stan (2026-12-02, partia v1.20 — `removeItem`)
- Wybór człowieka 2026-12-02: „1 robimy oraz 4 pozostałe dwa w ogóle nie robimy” → `removeItem` teraz, potem sekcja 5; P7 i P9 odrzucone (D8).
- Produkcja = `main` = `fix/partia-2-pdf-data` = v1.20 (`33ea35f`). Zgoda człowieka 2026-12-02: „Tak, wdrażaj”. Workflow Pages: success; index → `index-DyOZnOdf.js` zawiera `v1.20`.
- v1.20: `MediaUploader.removeItem` nie kasuje plików od razu; `queueMediaDelete` w `storage.js` wpisuje id do kolejki, `saveReport` po udanym zapisie kasuje tylko pliki, których nie wskazuje żaden raport (bez niezapisanych raportów i importu w toku). Zamyka też kasowanie zdjęcia wspólnego z kopią sprzed v1.9.
- Build OK; `test:e2e` 55/55. Nowy test „removeItem” pada na v1.19 (plik skasowany mimo nieudanego zapisu), przechodzi na v1.20.
- Otwarte poza kolejką: pamięć Safari przy 30 zdjęciach niezmierzona; CI na `ubuntu-24.04` — odpiąć po aktualizacji Playwrighta.
- Niesprawdzone na sprzęcie: Edge/Chrome na Windows `canShareFiles()` + Outlook (v1.16); dwie karty na iPhonie (W7); adnotacja 48 MP na iPhonie Pro (v1.19).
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

## Cel i środowisko
PWA klient-only (React 18 + Vite, localStorage + IndexedDB), deploy GitHub Actions → Pages po pushu do `main`.
Dokumentacja: `APLIKACJA.md` (§4 „Ochrona przed utratą danych”). Testy: `npm run build` + `npm run test:e2e` (Playwright, testuje `dist` — najpierw build).
Status przeglądu: `PRZEGLAD-2026-11-30.md` (✔ = zrobione; przed propozycją tematu sprawdź `git log -S` w kodzie).

Wykonane decyzje: `docs/DECYZJE.md`.

## Kolejne partie
- Sekcja 5b: `DEPLOY.md` do stanu z kontem GitHub i Pages | model: Sonnet medium
- Sekcja 5c: przegląd luk w testach (import z konfliktem, pełna pamięć, usuwanie, północ) — dopisać tylko brakujące | model: Opus medium
- Sekcja 5d: wspólny szkielet 6 formularzy — najpierw partia „-0” z planem (`szkielet_plan.md`), kod bez zmian | model: Opus high

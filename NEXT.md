# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: wdrożenie v1.17 (push + fast-forward `main`, za zgodą człowieka), potem wybór kolejnego tematu z „Otwarte” | model: Sonnet medium | Codex: brak (krok wdrożeniowy)
Postęp: 3/3 wyniki z decyzji 2026-12-01 (W8+W9 ✔, L7/A4 ✔, W7 ✔)

## Stan (2026-12-01, W7 → v1.17)
- W7 zrobione na gałęzi `fix/partia-2-pdf-data`, NIE na produkcji: `main` = v1.16. Wdrożenie = push gałęzi + fast-forward `main` → GitHub Actions → Pages.
- W7: `useAutoSave` pamięta `updatedAt` wersji karty i przed zapisem czyta dysk (`readStoredReport`). Bez niezapisanej edycji karta wczytuje wersję z innej karty; z edycją — baner „Zachowaj moją / Wczytaj z innej karty” (`ReportTopBar.jsx`); usunięty raport nie wraca bez pytania. APLIKACJA.md §4 i §12.
  Build OK, `npm run test:e2e` 52/52; 3 nowe testy W7 padają na v1.16. Baner obejrzany w podglądzie (tryb ciemny).
- Ograniczenie W7: konflikt wykryty dopiero przy zamykaniu karty (`pagehide`) zostaje bez zapisu — wygrywa wersja z dysku.
- Niesprawdzone na sprzęcie: Edge/Chrome na Windows `canShareFiles()` + Outlook w oknie udostępniania (v1.16); dwie karty na iPhonie (PWA i Safari mają na iOS osobną pamięć — W7 dotyczy głównie desktopu/Androida).
- Otwarte poza kolejką: `MediaUploader.removeItem` kasuje blob od razu, także gdy zapis padł; testy partii 1 nie sprawdzone na v1.8;
  sekcje 3/5 przeglądu (PRZEGLAD-2026-11-30.md) poza planem; pamięć Safari przy 30 zdjęciach niezmierzona; CI na `ubuntu-24.04` — odpiąć po aktualizacji Playwrighta.
- Poza Gitem od dawna: notatki SharePoint (4 pliki .md) i `.claude/` — nie ruszane.

## Obowiązujące decyzje
| # | decyzja | uzasadnienie (1 linia) |
|---|---|---|
| D1 | Każda zmiana kodu bumpuje wersję w `src/utils/version.js` i `package.json` | zasada z `version.js`; eksport stempluje wersją |
| D2 | Każda naprawa z przeglądu dostaje test E2E w `tests/smoke.spec.js` | dziś testy pokrywają tylko szczęśliwą ścieżkę |
| D3 | Pulpit „Analiza” i integracja SharePoint — nie teraz | człowiek 2026-11-30: „nie to ani pulpit ani integracja z sharepointem” |
| D4 | Data dnia tylko przez `todayLocal()` / `localDateOf()` z `src/utils/time.js` | `toISOString().slice(0,10)` daje dzień UTC (L1) |
| D5 | Braki krytyczne (`hard` w `validateReport.js`) blokują PDF dla klienta, mail i „Oznacz ukończony”; reszta „mimo to” | człowiek 2026-11-30: „Blokada krytycznych” |

## Cel i środowisko
PWA klient-only (React 18 + Vite, localStorage + IndexedDB), deploy GitHub Actions → Pages po pushu do `main`.
Dokumentacja: `APLIKACJA.md` (§4 „Ochrona przed utratą danych”). Testy: `npm run build` + `npm run test:e2e` (Playwright).

Wykonane decyzje: `docs/DECYZJE.md`.

## Kolejne partie
- Wdrożenie v1.17 (zgoda człowieka) | model: Sonnet medium
- Następny temat: do wyboru przez człowieka z listy „Otwarte poza kolejką” | model: Opus medium

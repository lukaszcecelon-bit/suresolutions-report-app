# NEXT — Raporty SURE (SureSolutions_ReportApp)
Następna partia: CZEKA NA CZŁOWIEKA — wybór tematu (P7 / P9 / `removeItem` / sekcja 5 przeglądu) | model: Opus medium | Codex: brak (do oceny po wyborze tematu)
Postęp: przegląd 2026-11-30, sekcje 1–4: 29/31 punktów ✔ (zostają P7, P9)

## Stan (2026-12-01, wdrożenie v1.19)
- Wybór człowieka 2026-12-01: „P5 adnotacja 48 MP”. Produkcja = `main` = `fix/partia-2-pdf-data` = v1.19 (`f386d38`). Zgoda człowieka 2026-12-01: „Tak, wdrażaj”. Workflow Pages: success; index → `index-CcoEkihT.js` zawiera `v1.19`.
- P5: `PhotoAnnotator` przy wczytaniu pomniejsza bazę > 16 MP do `MAX_CANVAS_PX` (16 mln px, limit iOS 16 777 216); baza oznaczona jako zmieniona, więc zapis oddaje ją jako nową czystą bazę, a `initialShapes` są przeskalowane (`scaleShape`). Każdy błąd zapisu (toBlob → null, brak kontekstu, wyjątek) → toast, edytor zostaje otwarty.
- Skutek uboczny (świadomy): zaadnotowane zdjęcie 48 MP trafia do eksportu jako ~16 MP (4618×3464).
- Build OK; `test:e2e` 54/54. Nowy test „P5” pada na v1.18 (brak komunikatu), przechodzi na v1.19. Nieobejrzane na prawdziwym iPhonie Pro.
- Otwarte z przeglądu: P7 (pamięć podglądu PDF), P9 (duże wideo w ZIP/backupie), sekcja 5.
- Otwarte poza kolejką: `MediaUploader.removeItem` kasuje blob od razu, także gdy zapis padł; pamięć Safari przy 30 zdjęciach niezmierzona; CI na `ubuntu-24.04` — odpiąć po aktualizacji Playwrighta.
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

## Cel i środowisko
PWA klient-only (React 18 + Vite, localStorage + IndexedDB), deploy GitHub Actions → Pages po pushu do `main`.
Dokumentacja: `APLIKACJA.md` (§4 „Ochrona przed utratą danych”). Testy: `npm run build` + `npm run test:e2e` (Playwright, testuje `dist` — najpierw build).
Status przeglądu: `PRZEGLAD-2026-11-30.md` (✔ = zrobione; przed propozycją tematu sprawdź `git log -S` w kodzie).

Wykonane decyzje: `docs/DECYZJE.md`.

## Kolejne partie
- Następny temat do wyboru: P7 / P9 / `removeItem` / sekcja 5 przeglądu | model: Opus medium

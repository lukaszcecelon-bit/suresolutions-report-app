# Deploy na GitHub Pages

Stan na 2026-12-16 (v1.25).

## Gdzie to stoi

- **Adres aplikacji:** https://lukaszcecelon-bit.github.io/suresolutions-report-app/
- **Repo:** `lukaszcecelon-bit/suresolutions-report-app`, **publiczne**. Nie commituj danych
  klientów, eksportów, haseł ani kluczy: wszystko w repo widzi każdy.
- **Pages:** źródło = GitHub Actions (workflow `.github/workflows/deploy.yml`).
- **Środowisko `github-pages`** przyjmuje wdrożenia tylko z gałęzi `main`. Push innej gałęzi
  niczego nie publikuje.
- `vite.config.js` ma `base: './'`, więc ta sama paczka działa pod dowolną ścieżką.

## Jak wydać nową wersję

1. Podbij wersję w `src/utils/version.js` i `package.json` (każda zmiana kodu, która trafia
   do użytkownika — numer w nagłówku potwierdza, że telefon pobrał aktualizację).
2. Sprawdź lokalnie: `npm run build`, potem `npm run test:e2e` (testy biegną na `dist`).
   Czytaj wiersz „N passed / failed”, nie sam kod wyjścia potoku.
3. Commit na gałęzi roboczej.
4. **Publikacja = przesunięcie `main`.** Tylko za zgodą właściciela aplikacji:

   ```powershell
   git branch -f main HEAD
   ```

   ```powershell
   git push origin main
   ```

5. Actions robi resztę w ~2,5 min: `npm ci` → build → Chromium → testy E2E → publikacja.
   Padnięty test zatrzymuje wdrożenie, produkcja zostaje na poprzedniej wersji.
6. Sprawdź wynik:

   ```powershell
   gh run list --workflow deploy.yml -L 3
   ```

   i numer wersji w nagłówku aplikacji pod adresem produkcyjnym.

## Gdy wdrożenie padnie

- Co padło: `gh run view <id> --log-failed`.
- Błąd w kodzie albo teście → poprawka, nowa wersja, znowu punkt 4.
- Chwilowy kłopot po stronie GitHuba (pobieranie, sieć) → ponów bez zmian:
  `gh run rerun <id>` albo `gh workflow run deploy.yml` (uruchamia ręcznie na `main`).
- Zabezpieczenia w workflow, nie usuwaj ich bez powodu:
  - `runs-on: ubuntu-24.04` przypięte — Playwright 1.60 nie ma Chromium na 26.04
    (padło v1.13). Odpiąć po aktualizacji Playwrighta.
  - `timeout-minutes` na zadaniu i krokach — 2026-08-19 `playwright install` wisiał 3,5 h.
  - `playwright install chromium` bez `--with-deps` — wariant z `apt-get` się zawieszał.

## Wycofanie wersji

`git revert <commit>` na gałęzi roboczej, podbita wersja, publikacja jak wyżej.
Bez `push --force` na `main`: historia wdrożeń musi się zgadzać z tym, co było na produkcji.

## Aktualizacja na telefonach

PWA działa w trybie `registerType: 'prompt'`: po wdrożeniu aplikacja pokazuje baner
„Nowa wersja”, użytkownik klika „Odśwież”. Ręczne sprawdzenie: klik w numer wersji w nagłówku;
na iPhonie w razie potrzeby „Wymuś odświeżenie” albo całkowite zamknięcie aplikacji.
Instrukcja dla użytkownika jest w aplikacji (`src/pages/Help.jsx`, „Aktualizacje aplikacji”).

Raporty leżą w pamięci urządzenia (localStorage + IndexedDB) i aktualizacja ich nie rusza.

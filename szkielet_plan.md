# Plan 5d — wspólny szkielet 3 formularzy (partia „-0”, 2026-12-16)

Źródło: `PRZEGLAD-2026-11-30.md` §5, punkt 1. Kod bez zmian w tej partii.

## Co się zmieniło od przeglądu

- Formularzy są **3**, nie 6 (D13): `ServiceReport.jsx` 434 linie, `SatFatReport.jsx` 621, `CommissioningReport.jsx` 930.
- Błąd L1 jest już naprawiony w jednym miejscu: wszystkie trzy biorą datę z `todayLocal()` (`src/utils/time.js`).
  Główny argument przeglądu („L1 trzeba poprawić w sześciu miejscach”) przestał obowiązywać.
- Już wspólne: `useReportPage` (autozapis, PDF, mail, blokada, podgląd), `ReportTopBar`, `ReportActionBar`,
  `LockBanner`, `Header`, `NotesList`, `SortableList`, `EmptyState`.

## Co jest nadal powielone (pomiar `Select-String`, Uruchomienie / SAT-FAT / Serwis)

| wzorzec | kopie | gdzie |
|---|---|---|
| nagłówek karty z licznikiem (`flex … justify-between mb-3 pb-2 border-b` + `h3` + licznik) | 2 / 3 / 4 | każda sekcja listowa |
| karta pozycji listy (≡, numer, skrót opisu, ✕ usuń) | 0 / 2 / 2 + `NotesList` | testy, punchlista, czynności, części |
| przycisk „+ Dodaj …” (długa klasa) | 0 / 2 / 2 + `NotesList` | jw. |
| `add/update/remove` pozycji listy z `confirm('Usunąć …')` | 1 / 3 / 2 | uczestnicy, testy, punchlista, czynności, części, zatrzymania |
| start stanu: `useState(() => getById(reportId) ?? defaultReport())` | 1 / 1 / 1 | każdy formularz |
| pola klient + lokalizacja (`SuggestInput` z podpowiedziami) | 0 / 1 / 1 | sekcja A |
| aliasy `todayISO = todayLocal`, `nowISO` | 1 / 1 / 1 | góra pliku |
| własna kopia `localDateOf` (D4: ma być z `time.js`) | 1 / 0 / 0 | `CommissioningReport.jsx:87` |

Szacowany zysk: ok. 150 linii mniej netto, a `CommissioningReport.jsx` z 930 do ok. 700 linii po wyniesieniu helperów czasu.

## Kroki (wszystkie w jednej partii wdrożenia, Opus high)

Kolejność od najmniejszego ryzyka. Po każdym kroku `npm run build`; E2E na końcu i po kroku 6.

1. **`useReportState(reportId, defaultReport)`** w `src/utils/useReportPage.js` (albo osobny plik) — zastępuje 3 kopie startu stanu.
   Usunąć aliasy `todayISO`/`nowISO`, wołać `todayLocal()` i `new Date().toISOString()` wprost.
2. **`useListField(setReport, key, { confirm, removeMessage, make })`** → `{ add, update, remove }`.
   Podmiana w SAT-FAT (testy, punchlista; uczestnicy mają dwa klucze — `side` — zostają albo dostają wariant ścieżki)
   i Serwisie (czynności, części). Zatrzymania w Uruchomieniu zostają (inna logika: czasy, `durationMs`).
3. **`<SectionCard id title count>`** w `src/components/common/` — nagłówek karty z licznikiem. 9 miejsc.
4. **`<ListItemCard index label onRemove removeLabel dragHandle>`** i **`<AddButton>`** — karta pozycji i przycisk dodawania;
   `NotesList` przechodzi na nie. **Zachować `aria-label` bez zmian** („Usuń czynność”, „Usuń wpis” …) — test
   `smoke.spec.js:1219` i inne szukają przycisków po nazwie.
5. **`<ClientLocationFields header onChange clientSug locationSug>`** — sekcja A Serwisu i SAT-FAT.
6. **Uruchomienie:** usunąć własne `localDateOf` (import z `time.js`, D4); helpery czasu
   (`setTimeOnISO`, `isoOnDate`, `addDays`, `dayOffset`, `clampOffset`, `moveKeepingOffset`, `shiftDays`,
   `stopOnSessionDay`, `formatDuration`, `formatDurationShort`) → `src/utils/commissioningTime.js`;
   podkomponenty `StopsTable`, `NotesSection`, `Stat` → `src/components/reports/commissioning/`.
   Uwaga: lokalne `localDateOf` nie zwraca `''` dla złej daty, wersja z `time.js` tak — sprawdzić wywołania
   (sprawdzone: 4 wywołania, każde dostaje poprawną datę albo stoi za warunkiem na `null` — zamiana bezpieczna).
7. **Zamknięcie:** D1 — v1.26 w `version.js` i `package.json`; `APLIKACJA.md` §11–12 (liczba testów 58,
   wersja) i opis szkieletu; `PRZEGLAD-2026-11-30.md` §5 ✔; build + E2E (oczekiwane 58/58, zachowanie bez zmian).
   D2: refaktor bez zmiany zachowania — nowy test tylko dla `useListField` (dodaj/usuń z potwierdzeniem w SAT-FAT,
   dziś testy usuwania obejmują tylko Serwis).

## Poza zakresem

- Fazy Uruchomienia (`setup/running/stopped/finished`) i logika zatrzymań — osobny, większy temat.
- Wspólny „silnik formularza” z opisu sekcji (schemat → JSX): za duża zmiana przy 3 formularzach.

## Pytania do człowieka (przed wdrożeniem)

1. **Zakres.** Zysk jest umiarkowany (ok. 150 linii, bez zmiany zachowania). Domyślnie: kroki 1–7 jedną partią.
   Wariant tańszy: tylko krok 6 (D4 i podział największego pliku) + 1, reszta „nie robimy”.
2. **Blokada ukończonego Uruchomienia.** `CommissioningReport.jsx` nie ma `<fieldset disabled>` ani `LockBanner`;
   po „Zakończ sesję” status = `completed`, a edycja zostaje celowo („obserwacje, wnioski i edycję rekordów możesz
   nadal uzupełniać”, l. 428). Ale w trybie ręcznym „Oznacz ukończony” mówi „Zostanie zablokowany do edycji”
   (`useReportPage.js:67`) — a nie zostaje. Domyślnie: zmienić tekst potwierdzenia dla Uruchomienia, blokady nie dodawać.

**Odpowiedzi (2026-12-16):** 1) „Pełne 1–7”. 2) bez odpowiedzi — stosujemy domyślne: tekst potwierdzenia
dla Uruchomienia w kroku 7 (np. parametr komunikatu w `finishReport`), bez blokady.

## Zrobione / Zostaje

- Zrobione: pomiar i plan (5d-0); kroki 1–7 (5d, v1.26).
- Zostaje: nic. Odstępstwo: `nowISO` w Uruchomieniu zostaje (7 użyć).

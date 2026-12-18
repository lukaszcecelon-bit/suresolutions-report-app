# Raporty SURE — dokumentacja aplikacji

> Aktualny, kompletny opis aplikacji. Stan na **v1.9**.
> Plik utrzymywany ręcznie — przy większych zmianach aktualizuj odpowiednią sekcję.

**Live:** https://lukaszcecelon-bit.github.io/suresolutions-report-app/
**Repo:** https://github.com/lukaszcecelon-bit/suresolutions-report-app

---

## 1. Czym jest aplikacja

**Raporty SURE** to aplikacja webowa (PWA) dla firmy **SureSolutions** do tworzenia
raportów inżynierskich dla klienta: uruchomień maszyn, serwisów i odbiorów
SAT/FAT. (Moduły testów prototypów, ticketów z montażu i reklamacji usunięto
w v1.24 — decyzja ostateczna, człowiek 2026-12-16.) Działa na telefonie (zainstalowana z ekranu głównego)
i na komputerze.

**Kluczowe założenie architektoniczne:** aplikacja jest **w 100% kliencka** —
brak backendu, brak logowania, brak kosztów serwerowych. Wszystkie dane
(raporty, zdjęcia, wideo) trzymane są **lokalnie na urządzeniu**. Pozostajemy
przy tym modelu aż do napotkania realnej ściany; backend (np. integracja z
SharePointem) tylko po wyraźnej decyzji biznesowej.

---

## 2. Stos technologiczny

| Warstwa | Technologia |
|---|---|
| UI | React 18, Tailwind CSS 3 |
| Bundler | Vite 8 (rolldown) |
| PWA / offline | vite-plugin-pwa + Workbox (`registerType: 'prompt'`) |
| Routing | własny, oparty o hash (`#/typ/id`) — bez react-router |
| Generowanie PDF | jsPDF 4.2 + jspdf-autotable 5.0 + osadzony font Roboto |
| Podgląd PDF w apce | pdf.js (pdfjs-dist 6.x, build `legacy`) → render na `<canvas>` |
| Paczki ZIP / sync | JSZip |
| Eksport rejestru (XLSX) | SheetJS (`xlsx` 0.20.x z CDN SheetJS, nie z npm) — leniwie, wykluczony z precache |
| Drag & drop | @dnd-kit |
| Testy E2E | Playwright + pdf-parse (weryfikacja treści PDF) |
| Hosting | GitHub Pages + GitHub Actions |

---

## 3. Architektura i przepływ

- **`src/App.jsx`** — szkielet: nagłówek (logo, ⚙️ Ustawienia, przełącznik
  motywu, `VersionBadge`), routing po hashu, providery
  (`ErrorBoundary → ThemeProvider → SWProvider → ToastProvider`), prośba o
  trwałość pamięci (`navigator.storage.persist()`), wstępne ładowanie ciężkich
  bibliotek PDF w tle (`warmupLibs`), bezczynne sprzątanie osieroconych blobów
  (`sweepOrphanedMedia`, patrz §4) oraz globalny baner ostrzeżeń o pamięci
  (`StorageAlerts`).
- **Dolny pasek nawigacji** (`TabBar`, v0.42): `Start / 🗂 Raporty / Pomoc` —
  wzorzec zainstalowanej aplikacji mobilnej (strefa kciuka, safe-area na iOS).
  Widoczny tylko na ekranach najwyższego poziomu (`TAB_ROUTES`); formularze
  raportów go chowają (drill-down z „← Strona główna"). „?" zniknął z nagłówka
  (Pomoc jest zakładką).
- **Routing (hash):** `#/` (Start), `#/reports` (lista), `#/new`,
  `#/commissioning/:id`, `#/service/:id`, `#/satfat/:id`, `#/help`, `#/settings`.
  Stare linki `#/prototype|complaint|lesson/…` prowadzą na Start (v1.24).
- **Strefy typów** (`src/utils/reportMeta.js`, v0.42) — jedno źródło prawdy
  (labels/ikony/kategorie/akcenty): od v1.24 jedna strefa **🏢 Dla klienta**
  (niebieski `sure-blue`: serwis, SAT/FAT, uruchomienie) — akcent kart listy
  i strefa w `#/new`. Strefa „🔒 Wewnętrzne” i segment stref na liście zniknęły
  razem z usuniętymi typami. `isActiveType(r)` mówi, czy typ jest obsługiwany;
  `REMOVED_TYPE_LABELS` trzyma nazwy usuniętych typów do komunikatów.
- **Raporty usuniętych typów (v1.24):** jeśli leżą w pamięci urządzenia, nie są
  kasowane — nie ma ich na Starcie ani w zakładce Raporty, ale jadą w pełnym
  backupie, a ich zdjęć nie rusza sprzątanie mediów. Import paczki pomija je
  z komunikatem „Pominięte — typy usunięte z aplikacji” (paczka z samymi takimi
  raportami → czytelny błąd).
- Każda strona raportu korzysta ze wspólnego hooka **`useReportPage`** i ze
  wspólnego paska **`ReportActionBar`**.

---

## 4. Przechowywanie danych

### Raporty — `localStorage`
- Każdy raport pod własnym kluczem **`suresolutions.report.v2:<id>`**
  (wcześniej była jedna wielka tablica — autosave przepisywał całą bazę).
- W pamięci trzymany jest **cache** (czytany raz na sesję; zdarzenie `storage`
  z innej karty go unieważnia).
- **`SCHEMA_VERSION` = 4** + `migrateReport()` — kumulatywne, idempotentne
  migracje kształtu danych przy odczycie (trwałe przy najbliższym zapisie):
  - v0→v1: `service.observations` string→lista, `satfat.punchlist` pole `media`;
  - v1→v2: `service.recommendations`, `commissioning.observations` i
    `.conclusions` string→lista rekordów;
  - v2→v3: `satfat.conclusions` string→lista rekordów;
  - v3→v4 (v0.52): **klient i lokalizacja → `header`** (przedtem `service.visit`
    i `satfat.info`; uruchomienie (i usunięte później typy) nie miało ich wcale, więc
    wypadały z analiz „per klient"). Stare klucze są USUWANE, żeby nie powstały
    dwa źródła prawdy. Resolvery `src/utils/reportFields.js`
    (`reportClient`, `reportLocation`, `reportTimeRange`, `reportMinutes`)
    czytają nowe miejsce z fallbackiem na stare — dla paczek `.suresync`
    zaimportowanych ze starszej wersji apki.
  Helper `strToRecords()` zamienia stare pola tekstowe na listę `[{id,text,media}]`.
- Plik: `src/utils/storage.js` (`loadAll`, `getById`, `upsert`, `remove`,
  `newId`, `cloneReport`). `cloneReport` (duplikat raportu) dla każdego typu
  przelicza numer raportu z zachowanego numeru projektu (`URU-/RPT-/FAT-/SAT-/PRT-/REK-/LL-`).

### Media — IndexedDB `suresolutions.images.v1` (VERSION 4)
- `images` — miniatury 400×300 (dataURL, do UI i osadzenia w PDF),
- `originals` — pełne oryginały zdjęć (Blob, do paczki ZIP); tu też leży
  **czysta baza edycji** adnotacji (`editBaseId`, patrz niżej),
- `videos` — pliki wideo (Blob),
- `medium` — cache 1200×900 per `originalId` (do dużych zdjęć w PDF; liczone raz).
  Wpis `{d, w, h, s}` pamięta rozmiar oryginału (`s`); wpis z innym rozmiarem to
  cache starszej wersji zdjęcia i jest pomijany, a spóźniony zapis nie nadpisze
  cache nowszego oryginału (v1.31, B6).
- Plik: `src/utils/imageStore.js`.
- **Nie-destrukcyjne adnotacje (v0.46):** element media zdjęcia trzyma trzy
  powiązane artefakty — `originalId` (obraz SPŁASZCZONY z wypalonymi uwagami, do
  ZIP/PDF), `editBaseId` (CZYSTA baza bez uwag) i `shapes` (wektorowe adnotacje w
  `report.json`). Ponowne otwarcie edytora wczytuje czystą bazę + kształty, więc
  uwagi da się poprawić/usunąć po wyjściu (patrz §8, PhotoAnnotator).
  Od v1.31 pozycja trzyma też `shapesSize` `{w, h}` — układ współrzędnych kształtów.
  Edytor skaluje kształty do faktycznej bazy (paczka `lite` pomniejsza bazę;
  pozycjom sprzed v1.31 paczka dopisuje wymiary bazy sprzed pomniejszenia) — B1.
  Od v1.33 (A15) zapis adnotacji nie podmienia plików w miejscu: nowa baza,
  oryginał i miniatura dostają nowe id w jednej transakcji (`putPhotoVersion`),
  a pozycja przełącza się na nie jednym zapisem raportu. Przy pierwszej
  adnotacji bez kadru czystą bazą zostaje dotychczasowy oryginał (bez kopii).
  Poprzednie pliki kasuje `queueMediaDelete` po udanym zapisie raportu.

### Bezpieczeństwo danych (v0.47)
Jedyna kopia raportów to urządzenie, więc warstwa ochronna pilnuje, by praca nie
przepadła po cichu:
- **Twardy błąd zapisu (quota).** Gdy `localStorage` jest pełny, `upsert` emituje
  zdarzenie `suresolutions:storage-full`; komponent `StorageAlerts` pokazuje
  uporczywy czerwony baner „Pamięć pełna" z przyciskiem backupu (wcześniej
  autosave tylko logował błąd i „udawał sukces" — zmiany ginęły po reloadzie).
- **Przypomnienie o backupie.** Pulpit (Start) przypomina o kopii, gdy jest
  ≥3 raporty i brak backupu lub minęło >14 dni (`getLastBackupAt`/`setLastBackupAt`,
  osobny klucz `suresolutions.lastBackupAt`); ostrzega też przy >85% zapełnienia
  pamięci (`getStorageEstimate`).
- **GC osieroconych blobów** (`sweepOrphanedMedia`, wołane bezczynnie przy
  starcie): usunięcie zdjęcia/rekordu w raporcie kasowało dotąd tylko referencję
  w JSON, nie blob w IndexedDB — teraz martwe zdjęcia/miniatury/wideo bez żadnej
  referencji są sprzątane (zbiór referencji z `collectMediaIds` po wszystkich
  raportach; `editBaseId` też jest liczony jako referencja).
- Wspólny `backupAllReports()` (buduje paczkę + udostępnia/pobiera + stempluje
  znacznik); nazwa backupu z godziną (koniec kolizji kilku kopii tego samego dnia).
  Od v1.31 (B3) liczy pliki, które raporty wskazują, a których nie ma na urządzeniu:
  brak zdjęcia (miniatury/oryginału) = „Backup NIEPEŁNY” — plik wychodzi, ale bez
  stempla daty i bez namawiania do usuwania raportów; brak samego wideo (PDF-ED go
  nie niesie) — stempel jest, komunikat mówi o pominiętym pliku. Wspólny komunikat:
  `reportBackupResult()`.

### Ochrona przed utratą danych (v1.9, przegląd `PRZEGLAD-2026-11-30.md`)
- **Usunięcie zdjęcia/filmu pyta o potwierdzenie** (K5); ✕ i ✎ mają 44 px.
  Plik znika z IndexedDB dopiero po udanym zapisie raportu i tylko wtedy, gdy
  nie wskazuje go żaden raport (`queueMediaDelete` → `saveReport`, v1.20).
- **Usunięcie raportu kasuje tylko media, których nie używa inny raport** (K1).
- **Import zapisuje media dopiero po decyzji** (K2): „Pomiń" nie rusza niczego,
  „Nadpisz" plikiem `lite` nie podmienia pełnego oryginału pomniejszonym (od v1.31
  tylko, gdy zdjęcie się nie zmieniło — edytowane na drugim urządzeniu bierze z
  paczki oryginał i czystą bazę, B2), „Kopia" dostaje zdjęcia pod nowymi id
  (brakujące w paczce kopiuje z bazy).
- **„Nadpisz” bez ryzyka przy nieudanym zapisie (v1.31, B5):** plik zmieniający
  treść pod id używanym lokalnie idzie pod nowe id, plik identyczny nie jest
  przepisywany; stare pliki trafiają do `queueMediaDelete` i znikają dopiero po
  udanym zapisie. Nieudany zapis zostawia stary raport z jego zdjęciami.
- **Sprzątanie mediów (GC) wstrzymuje się**, gdy któryś wpis raportu jest
  uszkodzony, odczyt bazy padł albo baza jest pusta; blob młodszy niż 7 dni
  (wiek z id) albo o nieznanym wieku zostaje (K3). Konsola: `[GC] …`.
- **Nieudany zapis jest widoczny** (K4): `saveReport()` zwraca `{ok}`; wskaźnik
  pokazuje „⚠ NIE ZAPISANO", czerwony baner pojawia się przy każdym błędzie
  zapisu (nie tylko quota), a import zgłasza błąd zamiast „Zaimportowano".
- **Backup anulowany w oknie udostępniania nie stempluje znacznika** (W1).
- **Usuwanie zbiorcze działa tylko na widocznych**; zmiana filtra zdejmuje
  zaznaczenie z ukrytych (W2).
- **v1.11 (audyt diffu v1.9+v1.10):** „Nadpisz" daje nowe id mediom, które
  wskazuje też inny lokalny raport (Z1); GC pomija sprzątanie, gdy któryś
  zapis raportu padł (`hasUnsavedReports()`, Z2) albo trwa import
  (`withMediaWriteLock`, Z3); przeładowanie (aktualizacja, „Wymuś
  odświeżenie") po nieudanym zapisie pyta, zamiast kasować zmiany z RAM (Z4).
- **v1.12 (import):** `readPackage` sprawdza każdy raport (id, znany typ,
  schemat nie nowszy niż aplikacja, poprawny JSON) i migruje stary schemat,
  zanim cokolwiek trafi do bazy (W3, W5); `saveReport` też migruje przed
  stemplem wersji. Import zachowuje `updatedAt` źródła, a przy równych czasach
  domyślna akcja konfliktu to „Pomiń" (W4). Pierwszy nieudany zapis zatrzymuje
  import (W5).
- **v1.17 (dwie karty, W7):** autosave pamięta `updatedAt` wersji, na której
  pracuje karta, i przed każdym zapisem czyta raport prosto z `localStorage`
  (`readStoredReport`, z pominięciem cache). Zmiana z innej karty/okna: bez
  niezapisanej edycji karta po cichu wczytuje nowszą wersję (zdarzenie
  `storage` albo powrót z tła) z komunikatem; z edycją — nic nie nadpisuje,
  wskaźnik pokazuje „⚠ NIE ZAPISANO", a baner pyta: „Zachowaj moją wersję" /
  „Wczytaj wersję z innej karty". Raport usunięty w innej karcie nie wraca bez
  „Przywróć raport z moimi zmianami". Ograniczenie: konflikt wykryty dopiero
  przy zamykaniu karty (`pagehide`) zostaje bez zapisu — wygrywa wersja z dysku.
- **v1.36 (wyjście, usuwanie):** „Zapisz i wyjdź" i „← Strona główna" zapisują
  jawnie (`flushNow`) i wychodzą dopiero po udanym zapisie; konflikt kart
  zostawia raport otwarty z banerem, nieudany zapis pyta „Wyjdź bez zmian"
  (D6). Logo w nagłówku i „wstecz" przeglądarki nadal wychodzą bez tej bramki.
  `remove()` najpierw usuwa wpis, pliki mediów dopiero po sukcesie, i zwraca
  `{ok, error}` — lista raportów nie melduje „usunięty", gdy wpis został (D7).

### Ustawienia — `localStorage` `suresolutions.settings.v1`
- `sharepointSubfolder` (domyślnie `08. Notesy`),
  **`defaultAuthor` + `defaultRole`** (podpowiadane w nowych raportach na tym
  urządzeniu — każdy z zespołu ustawia raz i nie wpisuje w kółko),
  **`stopReasons`** (konfigurowalna lista powodów zatrzymań w raporcie
  uruchomienia; „Inne" doklejane zawsze). Helpery: `getDefaultAuthor()`,
  `getDefaultRole()`, `getStopReasons()`; stałe `ROLE_OPTIONS`,
  `DEFAULT_STOP_REASONS`. Od v1.24 bez e-maila zakupowca i kategorii ticketu —
  stare wartości w `localStorage` są ignorowane. Plik: `src/utils/settings.js`, ekran `#/settings`.

---

## 5. Typy raportów (3)

| Typ | Trasa | Opis |
|---|---|---|
| **Uruchomienie / obserwacja maszyny** | `commissioning` | Sesja ze stoperem: start → logowanie zatrzymań na żywo → podsumowanie. |
| **Serwis na obiekcie** | `service` | Wizyta: dane wizyty, liczba obecnych, wykonane czynności, elementy do wymiany, obserwacje, rekomendacje. |
| **Odbiór SAT / FAT** | `satfat` | Uczestnicy, testy odbiorowe ze statusami, lista usterek (punchlist), wnioski, status końcowy, podpisy stron. |

Usunięte w v1.24 (decyzja ostateczna): testy prototypu (`prototype`), reklamacja
(`complaint`), ticket z montażu (`lesson`). Kod do wglądu w historii Gita (do `e08bc60`).

### Automatyczna numeracja
Użytkownik podaje **numer projektu** (np. `25-104`), a numer raportu tworzy się
sam wg wzorca `{PREFIX}-{nr projektu}-{data}`: `URU-` (uruchomienie), `RPT-`
(serwis), `FAT-`/`SAT-` (odbiór — zależnie od typu testu). Logika w `Header.jsx`
(`autoNumber`) + `computeReportNumber` w komponentach; walidacja żąda „Numeru
projektu" (nie „Numeru raportu").

### Rekordy powtarzalne (`NotesList`)
Obserwacje, rekomendacje i wnioski to **listy rekordów** `[{id, text, media}]`,
nie pojedyncze pola tekstowe — dodajesz kolejne wpisy przyciskiem „+ Dodaj",
każdy z własnym zdjęciem, dyktowaniem i zmianą kolejności. Wspólny komponent
**`src/components/common/NotesList.jsx`** obsługuje: serwis (obserwacje +
rekomendacje), uruchomienie (obserwacje + wnioski), SAT/FAT (wnioski).

### Specyfika raportu uruchomienia (commissioning)
- Fazy: `setup` (nagłówek + START) → `running`/`stopped` (timer na żywo, log
  zatrzymań) → `finished` (podsumowanie).
- **Obserwacje i wnioski dostępne NA BIEŻĄCO** — już w trakcie sesji (Faza 2),
  nie tylko po jej zakończeniu (komponent `NotesSection` → dwa `NotesList`).
- **Powody zatrzymań konfigurowalne** w Ustawieniach (`getStopReasons()` + „Inne").
- **Powód zatrzymania pusty na starcie i wymagany** (v1.30, D22): okno zatrzymania
  na żywo nie ma już z góry wybranego pierwszego powodu — „Zapisz i wznów" bez
  wyboru pokazuje błąd i nie wznawia maszyny. Tak samo ręcznie dodane zatrzymanie:
  modal edycji nie zamknie się bez powodu (można je usunąć). Zatrzymanie bez
  powodu (np. okno zamknięte przeładowaniem) daje ostrzeżenie przed PDF.
- **„Maszyna ruszyła” osobno od opisu** (v1.40, P14): okno zatrzymania ma na
  górze przycisk, który od razu zapisuje koniec przestoju (`activeStop.endAt`) i
  niczego nie wymaga. Licznik staje, okno pokazuje „Przestój zakończony o … —
  trwał …”, a przycisk zapisu zmienia się na „Zapisz zatrzymanie” (powód nadal
  wymagany). Zapis bierze zapamiętany koniec, więc czas robienia zdjęć i pisania
  komentarza nie wchodzi do przestoju ani nie zaniża dostępności. „Cofnij —
  maszyna nadal stoi” usuwa koniec (dotknięcie przez pomyłkę). „Zapisz i wznów
  maszynę” bez wcześniejszego „Maszyna ruszyła” działa jak dawniej (koniec =
  chwila zapisu). Paski sesji i znacznik na kartach pokazują wtedy pracę maszyny
  („Sesja trwa”), nie postój.
- **„Anuluj zatrzymanie"** (v1.30) pyta o potwierdzenie, gdy szkic ma komentarz
  albo zdjęcia; pliki idą do kolejki kasowania (`queueMediaDelete`), jak przy
  usunięciu zapisanego zatrzymania — nigdy kasowane od razu (D9).
- **Każdy rekord zatrzymania jest edytowalny i usuwalny** — powód (w tym
  „Inne"), komentarz, media, godzina rozpoczęcia i czas trwania; edycja działa
  na żywo (auto-zapis), spójnie z resztą apki (`StopsTable` + modal edycji).
- **Ręczne dodanie zatrzymania** (v0.49) — „+ Dodaj zatrzymanie ręcznie" tworzy
  rekord i otwiera modal korekty czasu/powodu (gdy inżynier zapomni kliknąć na
  żywo). Od v1.0 dostępne także w podsumowaniu, a punktem odniesienia jest
  **początek sesji**, nie „teraz" — inaczej raport uzupełniany po fakcie dostawał
  zatrzymania z dzisiejszą datą (modal koryguje godzinę, nie dzień).
- **Wake Lock** (v0.48, `useWakeLock`) — w fazach `running`/`stopped` ekran nie
  gaśnie podczas obserwacji maszyny z live-timerem.

#### Szkic zatrzymania mieszka w raporcie (v1.0 — fix pułapki)
Powód, komentarz i media trwającego zatrzymania trzymane są w
`report.activeStop`, a modal jest **pochodną danych**
(`phase === 'stopped' && activeStop`), nie osobnym stanem komponentu.

Przedtem szkic siedział w `useState` modala, a jedyny przycisk „Zapisz i wznów
maszynę" był w środku tego modala. Każdy powrót do raportu w fazie `stopped` —
przeładowanie PWA przez iOS, aktualizacja apki, zwykłe wejście w raport z listy
— montował komponent bez modala i **maszyny nie dało się wznowić**: faza
`stopped` nie renderuje ani „ZATRZYMANIE MASZYNY", ani „ZAKOŃCZ SESJĘ", ani
dodawania zatrzymań. Zostawał czerwony ekran z rosnącym licznikiem. Zgłoszone
z terenu (sesja stała 5 h 50 min, zatrzymanie 39 min). Teraz modal odtwarza się
z danych, a wraz z nim wpisany wcześniej powód i komentarz. Zatrzymania
rozpoczęte przed v1.0 mają w `activeStop` samą godzinę — od v1.30 trzeba wtedy
wybrać powód (wcześniej wpadał pierwszy ze słownika), a stare, zablokowane
raporty i tak się odblokowują.

#### Tryb ręczny (awaryjny, v1.0)
`report.manual === true`. Wejście: **dyskretny kafelek pod przyciskiem START**
w fazie 1 („⌨ Wypełnij ręcznie (tryb awaryjny)") — celowo mały i na końcu, żeby
domyślną ścieżką został pomiar na żywo; potwierdzenie tłumaczy konsekwencje.
Raport przechodzi od razu do podsumowania, gdzie:
- **datę i godziny sesji wpisuje się z ręki** (pola „Data" / „Rozpoczęcie" /
  „Zakończenie" + wyliczony czas pracy); zapisywane są jako pełne znaczniki ISO,
  więc statystyki, PDF i eksport liczą się tą samą ścieżką co przy pomiarze,
- **zatrzymania dodaje się ręcznie** (log widoczny nawet gdy pusty),
- pasek akcji dostaje „✓ Oznacz ukończony" (w trybie live status ustawia
  zakończenie sesji, którego tu nie ma).

**Jeden dzień, jawna data (v1.1).** Cała sesja — godziny i wszystkie
zatrzymania — mieści się w dniu z pola „Data" (to samo pole co data raportu w
nagłówku, więc zmiana przelicza też numer raportu). Zmiana daty **przenosi
wszystkie wpisy** z zachowaniem godzin. Dzień nigdy nie dziedziczy się po
poprzedniej wartości pola: `isoOnDate(data, HH:MM)` zawsze bierze dzień z pola.

To był realny błąd v1.0. Poprzednia wersja dosuwała koniec sesji o dobę, gdy
wypadł przed startem („sesja przez północ"), a pole `type="time"` przechodzi w
trakcie pisania przez stany pośrednie — wpisując „14:50" mijasz „01:50", które
jest przed startem 07:25. Koniec lądował na kolejnym dniu, kolejna edycja
trzymała się już tego dnia i **czas pracy pokazywał 31:25:00 zamiast 07:25:00**;
bez widocznej daty nie było tego jak zauważyć ani poprawić (zgłoszone ze zrzutu
ekranu). Teraz koniec wcześniejszy od startu daje **ostrzeżenie**, nie cichą
korektę. Raporty ręczne zapisane przez v1.0 **naprawiają się przy otwarciu** —
`useEffect` sprowadza znaczniki na datę z nagłówka; sesje mierzone na żywo
zostają nietknięte, bo tam przełom doby jest prawdziwy.

Karta godzin jest widoczna **w każdym podsumowaniu**, nie tylko w trybie ręcznym
— po awarii telefonu koniec sesji bywa zapisany w złym momencie i musi dać się
poprawić. Znacznik „wypełniony ręcznie" pojawia się w podsumowaniu, w PDF (przy
godzinach sesji) i jako kolumna `Wypełniony ręcznie` / `recznie` w eksporcie
analitycznym — bez tego nie dałoby się odsiać sesji odtwarzanych z pamięci przy
liczeniu dostępności czy MTBF.

### Specyfika raportu serwisowego (service)
- **„⏱ Teraz"** przy godzinie przyjazdu i odjazdu — jedno tapnięcie wstawia
  bieżącą godzinę (`nowHHMM()` z `utils/time.js`).
- **Liczba osób obecnych na serwisie** (`visit.attendees`) — w sekcji danych
  wizyty i w PDF.
- **Ilość sztuk przy elemencie do wymiany** (`parts[].qty`, v0.52) — obok numeru
  katalogowego, kolumna „Szt." w PDF. Bez niej Pareto zużycia części liczyło
  tylko wystąpienia, nie sztuki.
- **Kilometry dojazdu** (`visit.travelKm`, v0.53) — patrz niżej.
- **Domyślny autor i rola** z Ustawień podpowiadane w nowym raporcie.

### Kilometry dojazdu (v0.53)
`visit.travelKm` przechowuje **łączny dystans w obie strony** — to ta liczba idzie
do rozliczenia, więc jedna wartość zamiast pary „w jedną stronę + przelicznik"
(dwa pola = dwa stany do pilnowania i niejasność w PDF, co właściwie znaczy
liczba). Odczyt i formatowanie w jednym miejscu: `travelKm()` / `travelKmLabel()`
w `utils/reportFields.js` — używają ich formularz, PDF i eksport.

**Dlaczego pole, a nie suwak.** Wartość jest rozliczeniowa, więc musi być dokładna
co do kilometra, a zakres to 0–kilkaset km: suwak na telefonie daje błąd rzędu
±10 km, nie pozwala wpisać liczby z klawiatury i i tak wymaga pokazania wartości
obok. Wygodę robią zamiast tego **chipy z historii** (`suggestTravelKm(client)`) —
dystans do danego klienta jest stały, więc druga i każda kolejna wizyta u niego to
jedno tapnięcie; najpierw wartości z wizyt u TEGO klienta, potem pozostałe.
Przycisk „×2" (podwajanie odległości w jedną stronę) był w propozycji, ale
**użytkownik uznał go za zbędny** — nie wracać do pomysłu.

Pod sekcją A wartość wraca echem obok czasu wizyty („Łączny czas wizyty: 2 h 30 min
· Dojazd: 128 km"). W PDF stoi jako **czwarta komórka** wiersza z godzinami
(`PRZYJAZD | ODJAZD | ŁĄCZNY CZAS | DOJAZD`) — `drawMetaTable` liczy szerokości
per wiersz, więc wiersz może mieć dowolną liczbę komórek. W eksporcie
analitycznym: kolumna `Dojazd [km]` / `dojazd_km` jako **liczba bez jednostki**
(jednostka w nagłówku), pusta gdy nie podano. Pole jest **opcjonalne** — nie
wchodzi do bramki kompletności, żeby nie unieważniać raportów tych, którzy km nie
rozliczają. `cloneReport` (duplikat wizyty) **zachowuje** kilometry, bo dystans do
tego samego klienta się nie zmienia.

### Klient i lokalizacja — pola przekrojowe (v0.52)
`header.client` i `header.location` są **wspólne dla wszystkich typów**
(migracja v3→v4, patrz §4). Miejsce edycji zostało tam, gdzie było w UI:
serwis i SAT/FAT mają je w swojej sekcji A, a uruchomienie
dostało opcjonalne pole **„Klient"** we wspólnym nagłówku (`Header` + prop
`showClient`). Podpowiedzi klienta i lokalizacji (`suggestClients`,
`suggestLocations`) zbierają się teraz z **wszystkich** typów, nie tylko z
serwisu. Klient trafił też do PDF uruchomienia.

### Godziny odbioru i testu (v0.52)
SAT/FAT (`info.startTime`/`endTime`) ma godziny „od–do" z przyciskiem „⏱ Teraz"
i wyliczonym czasem trwania pod spodem — bez nich nie dało się zmierzyć, ile trwa odbiór.
**Wynik testu i status końcowy odbioru** (v1.30, D21) startują puste („nie
oceniono") — wcześniej domyślne „Zaliczony"/„Zaakceptowano" robiło z
nieprzeklikanego raportu odbiór pozytywny. Nieocenione to ostrzeżenie „mimo to"
(nie brak krytyczny), w PDF „Nie oceniono"; stare raporty zachowują swoje wartości.
Arytmetyka czasu (`minutesBetween`, `durationLabel`) mieszka w
**`src/utils/time.js`** — jedno źródło dla formularzy, PDF-ów, pulpitu i eksportu
analitycznego (przedtem trzy kopie tej samej funkcji).

---

## 6. Generowanie PDF

Rdzeń: **`src/utils/pdf/core.js`** + 3 moduły per typ
(`service/commissioning/satfat.js`) + barrel
`src/utils/pdfGenerator.js`.

- **Natywny, kopiowalny tekst** (nie obraz): jsPDF + autotable + osadzony font
  **Roboto** (regular+bold). Dzięki ToUnicode tekst da się zaznaczać, kopiować,
  przeszukiwać (Ctrl+F) — także po polsku (ąćęłńóśżź). Pliki ~0,5 MB zamiast
  2–6 MB (poprzednio cały raport był rasterem z html2canvas).
- **Prymitywy** w core.js: `drawReportHeader` (logo), `drawMetaTable`,
  `drawSectionHeader` (keep-with-next), `drawStatCards`, `drawTable` (autotable
  z miniaturkami/badge w komórkach), `drawTextBlock`, `drawThumbsRow`,
  `drawSignatures`, `drawBadge`, `drawVideosTable`, `drawPhotoAppendix`, `drawEmpty`.
- **Załącznik fotograficzny** (`drawPhotoAppendix`) — na końcu PDF WSZYSTKIE
  zdjęcia raportu DUŻE (~pół strony A4, proporcje zachowane), z podpisem
  (kontekst + opis). Dzięki temu PDF jest samowystarczalny. Dodany do
  service/commissioning/satfat. Zawsze 2 zdjęcia na stronę (v1.38): każde ma
  pół wysokości strony, długi opis zmniejsza zdjęcie (maks. 118 mm, min. 60 mm).
- **Bez hiperłączy na zdjęciach** (v0.37) — miniaturki i duże zdjęcia w PDF nie
  są już klikalnymi linkami (mylące dla odbiorcy, bo prowadziły do plików w ZIP).
  Link zostaje wyłącznie przy **nazwie pliku wideo** (wideo nie da się osadzić w PDF)
  i tylko w PDF-ie z paczki ZIP (v1.18, P8): sam PDF ma notatkę „pliki są przekazywane
  osobno”, bez linków i bez odsyłania do paczki (`ctx.inPackage`).
- **Długie ciągi w tabelach** (v1.18, P6) — w kolumnach bez stałej szerokości słowo
  szersze niż 30 mm jest dzielone przed obliczeniem szerokości (`breakLongTokens`);
  przedtem długa nazwa pliku miażdżyła sąsiednie kolumny do 3–5 mm. Numer raportu
  w nagłówku łamie się jak tytuł.
- **Fabryka generatorów** (`makeReportGenerators`, v0.36) — każdy moduł deklaruje
  tylko `collectMedia`, funkcję rysującą `buildPdf` i `baseName`; fabryka tworzy
  `buildXPdf` i `buildXPackage` zwracające `{ blob, filename }` (bez pobierania).
  Usuwa powtarzalny boilerplate z modułów.

### Podgląd PDF w aplikacji (`src/components/common/PdfPreview.jsx`, v0.35)
- Renderuje **ten sam, wygenerowany PDF** na `<canvas>` przez pdf.js —
  działa wszędzie, także na iOS (gdzie `<iframe>`/`<embed>` z PDF bywa pusty).
- pdf.js i worker ładowane **leniwie** (osobny chunk, wykluczony z precache)
  przez `utils/pdfjs.js` — jedyne miejsce importu; build `legacy` (v1.28), bo
  zwykły build 6.x wymaga API, których Safari na iPhonach jeszcze nie ma,
  strony renderowane **na żądanie** (IntersectionObserver) — bezpieczne dla
  pamięci telefonu przy długich raportach.
- **„Udostępnij” / „Pobierz” w podglądzie wysyłają obejrzany plik** (v1.41, P13)
  — bez ponownego generowania; bramka braków krytycznych zostaje. Podgląd pamięta
  wersję raportu, z której powstał; gdy raport się zmienił (np. zapis z innej
  karty), okno pokazuje „podgląd nieaktualny”, a przycisk tylko odświeża podgląd.

---

## 7. Eksport, udostępnianie i wysyłka

Wspólny pasek **`ReportActionBar`**, w trzech rzędach:

- **Rząd 1 (zawsze):** „👁 Podgląd" (podgląd PDF w aplikacji, patrz wyżej) +
  „💾 Zapisz PDF na urządzenie" (zapis lekkiego PDF na dysk komputera / do Plików
  telefonu — najlepszy do wysyłki).
- **Rząd 2 — Web Share dostępny (telefon, też Edge/Chrome na Windows):**
  „📲 Udostępnij PDF" + „📦 Udostępnij ZIP" — wprost do systemowego okna
  (Teams/Mail/Pliki).
- **Rząd 2 — bez Web Share:** „📦 Zapisz ZIP".
- **„✉️ Wyślij mailem" — zawsze (od v1.16):** z Web Share otwiera systemowe okno,
  PDF idzie do poczty jako załącznik; bez niego (albo gdy okno zgłosi błąd)
  pobiera PDF, prosi o potwierdzenie ręcznego załączenia i otwiera Outlooka
  z gotowym tematem.
- **Rząd 3:** „✓ Oznacz ukończony" (jeśli dotyczy) + „🔄 Przenieś na inne
  urządzenie" + **„💾 Zapisz do Plików"** (tylko telefon — ten sam plik zapisany
  lokalnie zamiast udostępnionego; patrz §13, Teams na iOS) + „Zapisz i wyjdź".

**🔄 Przenieś na inne urządzenie** — patrz niżej: od v1.4 **PDF z zaszytymi
danymi**, nie osobna paczka.

Wybór share vs pobranie steruje `canShareFiles()` (`syncPackage.js`) — telefon
udostępnia, desktop pobiera i podpowiada mail. **Typ pliku w `navigator.share`
decyduje o tym, które aplikacje iOS w ogóle pokaże** — dlatego `File` dostaje MIME
z `mimeForFilename(nazwa)`, a payload zawiera wyłącznie `files` (patrz §13). Nazwa pliku = numer raportu (bez
podwójnej daty — `fileBase` w `core.js`).

### PDF z zaszytymi danymi — przenoszenie raportu (v1.4)
**Problem:** przeniesienie raportu wymagało osobnego pliku `.suresync`. To dawało
dwa różne pliki na to samo („który mam wysłać?"), nietypowe rozszerzenie bywa
blokowane przez pocztę i Teams, a przede wszystkim: **gdy monter wysłał sam PDF,
odbiorca nie mógł go wczytać do edycji** — musiał prosić o wygenerowanie paczki,
czyli o kolejną rundę w terenie.

**Rozwiązanie:** `🔄 Przenieś na inne urządzenie` produkuje **zwykły PDF raportu
z paczką `.suresync` zaszytą w środku** jako standardowy załącznik PDF
(`EmbeddedFiles` — ten sam mechanizm, którym e-faktury wożą XML w wydruku). Na
wydruku nie widać nic; dla apki to komplet danych. Jeden plik jest RAZEM
dokumentem do czytania i źródłem do edycji.

Jak to działa (`utils/pdfAttachment.js`):
- **Zapis:** jsPDF nie ma API do załączników, ale wystawia `newObject`/`out` oraz
  zdarzenia `postPutResources` (zasoby) i `putCatalog` (katalog) — obiekty
  `EmbeddedFile` → `Filespec` → drzewo `Names` dopisujemy ręcznie. Bajty idą jako
  „binary string" porcjami po 8 KB (jsPDF tak trzyma dane obrazów i przy zapisie
  robi `charCodeAt & 0xFF`), więc plik nie puchnie — **bez base64**.
- **Odczyt:** pdf.js `getAttachments()` + `getAttachmentContent(id)` (6.x) — pdf.js i tak jest w apce (podgląd PDF),
  więc zero nowych zależności. `readPackage()` wykrywa PDF po sygnaturze `%PDF-`,
  wyciąga paczkę i dalej idzie **niezmieniona** ścieżka importu: podgląd zawartości,
  wykrywanie konfliktów (nadpisz / dodaj jako kopię), odtworzenie mediów.
- Buildery `transfer` powstają w `makeReportGenerators` (jeden na typ), a
  `TRANSFER_BUILDERS` w `pdfGenerator.js` pozwala `useReportPage` sięgnąć po
  właściwy bez przekazywania go przez każdą z 6 stron.

Zweryfikowane: 3 MB losowych bajtów (z `0x00`, `0xFF`, `\n`, `\r`, `\`, `)`)
wraca z PDF-a **bajt w bajt**, a plik nie rośnie. Smoke test przechodzi pełną
pętlę: eksport → skasowanie raportu → import tego samego PDF-a → raport wraca
z detalami.

**Ograniczenia, o których trzeba wiedzieć:**
- **Zwykły „Zapisz PDF" danych NIE niesie** — do przenoszenia służy przycisk
  „Przenieś". Import mówi to wprost, gdy trafi na PDF bez danych.
- **Nazwa odróżnia plik roboczy od dokumentu** (v1.8): plik z danymi ma sufiks
  `-ED` (do edycji), czysty dokument zostaje samym numerem raportu. Do v1.7 oba
  nazywały się identycznie — nadpisywały się w jednym folderze, a archiwizacja
  w folderze projektu nie miała czego odsiać (patrz §14, archiwizacja). Znacznik
  siedzi też we właściwościach PDF (`keywords: suresync-transfer`) na wypadek
  zmiany nazwy po drodze. Import rozpoznaje paczkę po sygnaturze i zawartości,
  nie po nazwie — zmiana nazwy niczego nie psuje.
- Narzędzia, które **przepisują** PDF (drukowanie do PDF, kompresory, część
  komunikatorów), wyrzucą załącznik. Poczta i Teams przepuszczają plik bez zmian.
- To **przeniesienie, nie synchronizacja** — przy równoległej edycji wygrywa
  ostatni import (okno konfliktów pozwala wybrać nadpisanie albo kopię).
- Plik jest większy niż sam PDF (niesie też media), ale od v1.6 tylko nieznacznie
  — patrz niżej.
- `.suresync` **nadal się wczytuje** — stare paczki i backupy działają bez zmian.

### Waga pliku do przenoszenia — profil `lite` (v1.6)
**Problem z terenu:** „raporty do przenoszenia mają często powyżej 20 MB", a
skrzynki tną załączniki na 20 MB. Powód: zaszyta paczka niosła **pełnowymiarowe
oryginały zdjęć** (3–5 MB sztuka) i **wideo** — choć sam PDF renderuje zdjęcia
w 1200×900.

**Rozwiązanie:** `exportReportPackage(report, { media: 'lite' })` — używane
wyłącznie przez builder `transfer`:
- zdjęcia w **rozdzielczości raportu** (1200×900, ten sam cache `medium`, którym
  karmimy PDF; brakujące pozycje downsamplujemy w locie i cache'ujemy); pomniejszona
  jest też czysta baza adnotacji, dlatego `report.json` niesie `shapesSize` (v1.31, B1),
- czas edycji (`updatedAt`) z ostatniego zapisu na dysku, nie ze stanu strony
  (v1.31, B4),
- **bez wideo** (jeden film z telefonu bywa cięższy niż cała reszta raportu),
- gdy przeskalowanie wyszłoby większe niż wejście (mały obrazek, zrzut ekranu),
  pakowany jest oryginał.

Zapis idzie pod tą samą nazwą `originals/orig_{id}` co pełne oryginały, więc
**strona odbierająca nie wie o profilach** — po imporcie ma normalny oryginał,
tylko mniejszy. Manifest niesie `mediaProfile` i `stats.videosOmitted`; okno
importu pokazuje ostrzeżenie o pominiętych filmach, a komunikat po wygenerowaniu
podaje **rozmiar pliku** i liczbę pominiętych filmów.

Co odbiorca traci: **nic w wydruku** (PDF i tak renderuje 1200×900) — wyłącznie
zapas pikseli przy ponownym kadrowaniu. Pełną wierność dają „📦 ZIP" (jeden
raport) i „💾 Backup wszystko" (cała baza) — te zostają na profilu `full`.

Zmierzone (smoke test, zdjęcie 3200×2400 z szumem, czyli najgorszy przypadek dla
kompresji): **7,56 MB → 1,56 MB**. Test pilnuje relacji do paczki ZIP i domyka
pętlę: import w **czystym kontekście przeglądarki** musi odtworzyć zdjęcie
w IndexedDB. Downsample wylądował w `utils/imageScale.js` — `syncPackage.js` nie
może importować `pdf/core.js` (ściągnąłby jsPDF z fontami do bundla importu).

### Eksport ANALITYCZNY — cała baza w płaskich tabelach (v0.52)
Silnik: **`src/utils/analyticsExport.js`**. Wejście z menu ⋯ na zakładce Raporty
(sekcja „Analiza"): **„📈 Eksport analityczny → Excel"** i **„🧾 … → JSONL"**.
Zawsze obejmuje WSZYSTKIE raporty z listy (nie zaznaczony podzbiór — sens analizy
jest w pełnej historii); od v1.24 bez raportów usuniętych typów.

**Dlaczego osobna warstwa:** PDF jest dokumentem, a raport w localStorage
zagnieżdżonym JSON-em — żadne z tego nie wchodzi do tabeli przestawnej. Moduł
WYLICZA z raportów gwiazdę i jest warstwą **pochodną**: można ją przebudować bez
migracji i bez ryzyka dla danych z terenu.

Struktura (jedna definicja kolumn → dwa formaty; każda kolumna ma `key` = polski
nagłówek do XLSX i `id` = ASCII snake_case do JSONL):
- **`Raporty`** — tabela faktów, 1 wiersz = 1 raport: identyfikacja (report_id,
  typ, numer, data, rok, miesiąc, projekt, maszyna, klient, lokalizacja, autor,
  status) + miary wspólne (czas w minutach, zdjęcia, wideo, wpisy opisowe) +
  bloki per typ: serwis (czynności, części, części pilne, sztuki, rola, osoby
  obecne, **dojazd [km]**, status wizyty), uruchomienie (zatrzymania, czas zatrzymań, najdłuższe,
  **dostępność %**, **MTBF**, **MTTR**), SAT/FAT (testy pass/fail/cond/na,
  **FPY %**, usterki, usterki krytyczne, wynik odbioru, uczestnicy).
- **tabele-dzieci** (pomijane, gdy puste): `Zatrzymania`, `Czynności`, `Części`,
  `Testy`, `Usterki`, `Notatki` (obserwacje +
  rekomendacje + wnioski z kolumną „Źródło"). Każdy wiersz dziecka wiezie
  `report_id` + numer + datę + nr projektu + maszynę + klienta — **redundancja
  celowa**, żeby każdy arkusz pivotował się samodzielnie, bez relacji.
- **`Info`** — data eksportu, wersja apki, wersja schematu, liczniki wierszy oraz
  spis konwencji i definicji wskaźników (dostępność, MTBF/MTTR, FPY).

Konwencje danych (celowe, żeby arkusz dał się analizować też za dwa lata):
surowe wartości zamiast sformatowanych (**czas w minutach jako liczba**, nie
„3 h 20 min"), **klucz + etykieta w osobnych kolumnach** (`wynik_odbioru_key=accepted`
obok `Wynik odbioru=Zaakceptowano`), daty `YYYY-MM-DD` i znaczniki ISO 8601, **pusta
komórka = „nie dotyczy", NIE zero** (inaczej średnie kłamią), autofiltr na każdym
arkuszu, nazwa pliku z datą i godziną (`analiza-raportow_2026-07-24_1432.xlsx`) —
eksporty się nie nadpisują, więc folder w OneDrive staje się szeregiem czasowym
bez backendu.

Definicje wskaźników: **dostępność** = (czas sesji − czas zatrzymań) / czas
sesji; **MTBF** = czas sesji / liczba zatrzymań; **MTTR** = czas zatrzymań /
liczba zatrzymań; **FPY** = testy zaliczone / (wszystkie − N/A − nieocenione). Przy
zatrzymaniach kolumna `Powód` ma podstawiony tekst z „Inne", a `powod_slownik`
surową wartość — dzięki temu widać udział „Inne" i wiadomo, czym uzupełnić
słownik w Ustawieniach. Test `tests/smoke.spec.js` weryfikuje te wyliczenia
end-to-end (dostępność 92,5%, MTTR 4,5, MTBF 60, sumę sztuk części) oraz
migrację klienta v3→v4.

JSONL: 1 linia = 1 raport z **zagnieżdżonymi** dziećmi, klucze snake_case, każda
linia stemplowana wersją apki i datą eksportu (samoopisująca się nawet po
sklejeniu plików z wielu miesięcy). To ścieżka do Power BI / Pythona, więc
pobiera się wprost, bez okna „udostępnij".

**Stan wątku:** to komplet tego, co zaplanowano na tym etapie — pulpit „Analiza"
w apce i Power BI nad folderem w OneDrive są świadomie odłożone (patrz §14).
**Uwaga przy pierwszym eksporcie:** historyczne raporty nie mają pól dodanych w
v0.52 i v0.53 (dostawca, sztuki, godziny odbioru/testu, kilometry dojazdu) — te
kolumny będą puste i zapełnią się dopiero nowymi raportami. Klient dla serwisu i SAT/FAT zmigrował
się automatycznie (v3→v4), więc historia „per klient" działa wstecz dla tych
dwóch typów.

---

## 8. Funkcje wspólne

- **Auto-zapis** (`useAutoSave`) — debounce 300 ms, wskaźnik „Zapisano".
- **Pusty szkic NIE trafia do bazy** (v1.2) — patrz niżej.
- **Górny pasek raportu** (`ReportTopBar`) — powrót, „🗑 Odrzuć" i wskaźnik
  zapisu; jedna implementacja dla wszystkich 6 typów (wcześniej ten sam układ
  był przepisany w każdym z nich).
- **Walidacja przed eksportem** (`validateReport`) — modal z listą braków +
  scroll do pierwszej brakującej sekcji; można pobrać mimo to. (Podgląd NIE
  wymaga kompletu — można podejrzeć szkic.)
- **Live wskaźnik kompletności** (v0.48) — w sticky pasku sekcji (`SectionNav`)
  pasek postępu + „Brakuje N · X/Y" lub „✓ Kompletny"; tapnięcie skacze do
  pierwszego braku. Liczony z tego samego `validateReport` (jedno źródło —
  `buildChecks` zwraca `total`/`filled`), więc wskaźnik i bramka pobierania nigdy
  się nie rozjadą. Serwis i SAT-FAT (uruchomienie jest fazowe — bez paska).
- **Blokada ukończonych** — status `completed` → `<fieldset disabled>` +
  `LockBanner` z „Odblokuj edycję"; pobieranie działa mimo blokady.

### Pusty szkic nie trafia do bazy (v1.2)
Zgłoszenie: *„nawet jak przypadkiem kliknę nowy raport, to on już wisi w bazie"*.
Samo otwarcie raportu nigdy go nie zapisywało (auto-zapis pomija pierwszy render),
ale **wystarczyło jedno tapnięcie w cokolwiek** — np. w przełącznik statusu wizyty,
łatwy do trafienia przy przewijaniu na telefonie — i raport bez ani jednej wpisanej
wartości osiadał w bazie na stałe. Lista zapełniała się szkicami-widmami.

- **`isBlankReport(report)`** (`utils/reportFields.js`) — raport jest pusty, gdy nie
  ma ani jednego niepustego tekstu, żadnej pozycji listy i żadnego `true`, **poza**
  polami wypełnianymi automatycznie (data = dziś, autor i rola z Ustawień, domyślne
  `visitStatus`/`testType`/`finalStatus`/`sampleMethod`/`phase`). Skan jest
  generyczny (schodzi w głąb obiektu), więc obejmuje wszystkie 6 typów bez tabeli
  per typ. Kierunek ewentualnej pomyłki jest świadomy: brakujące pole domyślne
  oznacza „raport niepusty", czyli zachowanie jak dotąd — **nigdy odwrotnie**, więc
  realna treść nie może przez to zniknąć.
- **`useAutoSave`** pomija zapis, dopóki raport jest pusty **i** nigdy nie był
  zapisany (`savedOnceRef` startuje z `getById(id)`, więc raport otwarty z listy
  zachowuje się dokładnie jak wcześniej).
- **Wskaźnik mówi wprost** „Szkic — nie zapisany" zamiast milczeć albo pokazywać
  mylące „Zapisano".
- **„🗑 Odrzuć"** w górnym pasku (`ReportTopBar`) — usuwa raport i wraca na Start;
  pusty szkic bez pytania, przy wpisanych danych z potwierdzeniem. Celowo **nie**
  jest to pływający przycisk nad formularzem: taki guzik na telefonie zasłania pola
  i sam prosi się o przypadkowe tapnięcie, czyli o problem, który tu naprawiamy.
  Wyjście z raportu ma jedno miejsce — obok „← Strona główna".
- **„🧹 Usuń puste szkice (N)"** w menu ⋯ zakładki Raporty — jednorazowe sprzątanie
  po szkicach z wersji przed v1.2 (pozycja pojawia się tylko, gdy takie są).
- **Zdjęcia/wideo** (`MediaUploader`) — aparat / galeria / nagrywanie;
  kompresja do miniatury + zapis oryginału; **edytor adnotacji**
  (`PhotoAnnotator`) tapnięciem w miniaturę: strzałki, kółka, prostokąty,
  rysowanie odręczne, **tekst w miejscu**; **zoom (szczypanie / kółko myszy) +
  przesuwanie** do precyzyjnych adnotacji na zdjęciach z telefonu;
  **undo/redo** całej historii; **kadrowanie** i **obrót 90°**; zapis zachowuje
  jakość (PNG bezstratnie, JPEG 0.92 — bez degradacji przy wielokrotnej edycji).
  Adnotacje są **nie-destrukcyjne** — po wyjściu z edytora można wrócić i
  poprawić/usunąć naniesione uwagi (czysta baza + wektorowe kształty są
  zapisywane obok spłaszczonej wersji eksportowej).
  **Duże zdjęcia** (v1.19, P5): zdjęcie powyżej 16 MP (np. 48 MP z iPhone'a Pro)
  edytor pomniejsza przy otwarciu do ~16 MP, bo canvas iOS większy niż 4096²
  px nie zapisuje się (`toBlob` → `null`). Pomniejszona baza zapisuje się jako
  nowa czysta baza, a kształty przechodzą w jej układ. Nieudany zapis pokazuje
  komunikat i zostawia edytor otwarty z adnotacjami.
  **v1.30 (audyt v1.29, pakiet A):** zapis blokuje edytor z wskaźnikiem
  „Zapisywanie zdjęcia…" (drugie „Zapisz" i „Anuluj" nieaktywne); „Zapisz"
  zatwierdza wpisywany tekst i rozpoczęty kadr; kadr przesuwa kształty przed
  testem „w kadrze" (nie gubi adnotacji); **krótkie dotknięcie** niezaznaczonego
  kształtu go zaznacza, a **przeciągnięcie** rysuje nowy (trafienie tylko w obrys
  prostokąta/elipsy — wnętrze wolne do rysowania i tekstu); przesuwać można
  zaznaczony kształt; kształty i napisy nie wychodzą poza zdjęcie, a widok jest
  przycięty do zdjęcia jak eksport; powiększenie przetrwa zmianę układu; font
  napisu zależy tylko od kształtu (nie od ekranu), uchwyt uwzględnia liczbę
  wierszy; drugi palec albo `pointercancel` cofa przesunięcie w toku; grot
  krótkiej strzałki najwyżej połowa jej długości.
  **v1.39 (audyt-D9, P6):** edytor otwiera też dotknięcie samego zdjęcia (nie
  tylko ✎). Każdy przycisk edytora ma co najmniej 44 × 44 px (kolory: kółko
  w polu 44 px), paski omijają wcięcia ekranu (`env(safe-area-inset-*)`).
  Edytor jest oknem dialogowym (`role="dialog"`, `aria-modal`): fokus zostaje
  w nim, Escape cofa krok (kadr → rysowanie, zaznaczenie → brak), ale edytora
  nie zamyka — „Anuluj” porzuca adnotacje bez pytania.
  **v1.42 (P2) — numerowane znaczniki:** narzędzie „① Numer” stawia kółko
  z numerem (dotknięcie bez ruchu; przesunięcie albo drugi palec anuluje)
  i od razu pyta o opis do legendy (opcjonalny; „✎ Opis nr N” przy zaznaczonym).
  Numer nie jest zapisany — wynika z kolejności znaczników (`src/utils/photoMarkers.js`),
  więc po usunięciu i cofnięciu numeracja jest ciągła, a obraz i legenda liczą
  ją z tej samej listy. Wielkość z „Grubości”, pierścień z „Obwódki”.
- **Okna dialogowe** (`useModalFocus`, v1.39) — potwierdzenia, edytor zdjęcia,
  import paczki i przewodnik: fokus wchodzi do okna, Tab krąży po jego
  kontrolkach, Escape zamyka (import — nie w trakcie wczytywania), fokus wraca
  po zamknięciu. Okna nałożone (edytor → „Wyczyść?”) — klawisze obsługuje tylko
  górne.
- **Dyktowanie głosem** (`VoiceMic`) — w polach wielolinijkowych (`MicTextarea`)
  oraz, od v0.49, w opisowych polach jednoliniowych (`MicInput`): kryterium
  akceptacji SAT/FAT, komentarz części serwisu.
  Bez wsparcia Web Speech (Firefox) pola działają normalnie (graceful fallback).
- **Chipy autouzupełniania** (`SuggestInput`) — pola powtarzalne (klient,
  lokalizacja, numer/nazwa projektu, maszyna, autor, komponent, części) po
  wejściu w fokus pokazują **tapowalne podpowiedzi z historii** raportów
  (`suggestions.js`); tapnięcie wypełnia pole. Filtrowane po wpisywanym tekście.
- **Rekordy powtarzalne** (`NotesList`) — obserwacje/rekomendacje/wnioski jako
  lista wpisów „+ Dodaj", każdy ze zdjęciem i dyktowaniem (patrz sekcja 5).
- **Domyślny autor i rola** — prefill nowych raportów z Ustawień.
- **Drag & drop** kolejności (`SortableList`, @dnd-kit; long-press na mobile).
- **Tryb jasny/ciemny** (`ThemeContext`, bez FOUC).
- **Powiadomienia i dostępność** (v0.50): toasty na dole ekranu (bliżej kciuka,
  nad dolnym paskiem) z `aria-live`; modale potwierdzeń dostępne (`role="dialog"`,
  `aria-modal`, autofocus, `Escape` = anuluj, pułapka `Tab`, powrót fokusu);
  spójny pusty stan (`EmptyState`) na Start i Raportach; większe cele dotykowe
  (chipy filtrów, ✕ wyszukiwarki); dark-warianty chipów priorytetu/istotności.
- **Menu ⋯ na kartach listy** (v0.50) — rzadsze/destrukcyjne akcje (Duplikuj,
  Usuń) schowane w rozwijanym menu; „Otwórz" i „📄 PDF" zostają widoczne, więc
  czerwony „Usuń" nie sąsiaduje bezpośrednio z „Otwórz".
- **Start** (`#/`, przebudowany w v0.51) — pulpit „co teraz zrobić", ułożony wg
  **częstotliwości użycia**: powitanie → (ewentualne ostrzeżenia o pamięci/backupie)
  → **„+ Nowy raport" + 3 skróty do najczęstszych typów** (omijają ekran wyboru
  typu; kolejność wynika z Twojej historii, dopełniana strefą „dla klienta")
  → **„⏱ Wróć do pracy"** = 3 ostatnio edytowane raporty (wcześniej tylko 1)
  → link do pełnej listy → **metryki miesiąca jako jeden cichy wiersz na dole**
  (informacja, nie akcja — wcześniej trzy karty nad głównym przyciskiem).
- **Raporty** (`#/reports`, uporządkowane w v0.51) — **lista jest widoczna od
  razu**, nad nią tylko trzy wiersze: nagłówek (`+ Nowy` + menu ⋯), wyszukiwarka
  (debounced, przeszukuje też rekordy `NotesList`) z przyciskiem **„Filtry (N)"**
  (segment stref usunięty w v1.24 — została jedna strefa).
  - **Filtry zwinięte** — chipy typów i statusu
    rozwijają się na żądanie; licznik `(N)` na przycisku zostaje po zwinięciu,
    więc nic nie filtruje „w ukryciu". Obok licznik wyników i „Wyczyść".
  - **Narzędzia archiwum w menu ⋯** (rzeczy używane raz w miesiącu, wcześniej
    zajmowały stałe wiersze nad listą): „☑ Zaznacz wiele", „📥 Importuj raport
    z paczki", „💾 Backup wszystkich raportów" i eksport analityczny (patrz §7).
  - Lista ma stałą kolejność (wg `createdAt`), akcent strefy na lewej krawędzi
    karty, „Otwórz" + „📄 PDF" widoczne, a Duplikuj/Usuń w menu ⋯ karty.
    Multi-select ma pasek akcji zbiorczych nad TabBarem.
- **Onboarding** (jednorazowy tour) + **stała strona Pomocy** (`#/help`, z sekcją
  „Wysyłka do Teams — znane problemy").
- **Ustawienia globalne** (`#/settings`) — domyślny autor + rola, konfigurowalne
  powody zatrzymań, podfolder SharePoint, wskaźnik pamięci.

---

## 9. PWA / offline / aktualizacje

- Tryb **`prompt`** — nowa wersja czeka w „waiting", baner `UpdatePrompt`
  proponuje „Odśwież" (skipWaiting + reload). Kliknięcie `VersionBadge` ręcznie
  sprawdza aktualizacje (v0.43: czeka aż nowy SW się zainstaluje, nie sztywne
  1,2 s) i — gdy nic nie znajdzie — proponuje **„Wymuś odświeżenie"**
  (`forceUpdate`: czyści cache Workboxa + reload) dla upartej PWA na iOS.
  `updateNow` ma zapasowy reload po 2,5 s (iOS bywa głuchy na `controllerchange`).
- **Precache** (Workbox): kod + font Roboto (świadomie, do generowania PDF
  offline). **Wykluczone z precache**: martwe opcjonalne zależności jsPDF
  (`index.es`, `purify.es`, `html2canvas`), **pdf.js + worker** (~1,3 MB) oraz
  **SheetJS `xlsx`** (~430 KB) — ładowane online dopiero przy 1. użyciu (podgląd
  PDF / eksport rejestru XLSX). Nazwane chunki (`pdfjs`, `xlsx`) w `codeSplitting.groups`.
- Instalacja PWA z ekranu głównego (`InstallPrompt`). Na Androidzie/desktopie
  przycisk „Zainstaluj" (`beforeinstallprompt`); na **iOS** (gdzie Safari tego
  zdarzenia nie odpala) — instrukcja „Udostępnij → Do ekranu początkowego"
  (v0.50), inaczej użytkownicy iPhone nie widzieli żadnej podpowiedzi.

---

## 10. Struktura plików (`src/`)

```
App.jsx                     # szkielet, routing, providery, VersionBadge, TabBar
main.jsx                    # punkt wejścia
pages/
  Start.jsx                 # pulpit: powitanie, statystyki, + Nowy, „kontynuuj ostatni"
  Reports.jsx               # zakładka 🗂: pełna lista, segment stref, filtry, multi-select, import/backup/rejestr
  NewReport.jsx             # wybór typu raportu (dwie kolorowe strefy)
  Help.jsx                  # pomoc
  Settings.jsx              # ustawienia globalne
components/
  reports/                  # 3 komponenty: Commissioning/Service/SatFat
  common/                   # Header, MediaUploader, PhotoAnnotator, VoiceMic, AutoSaveIndicator,
                            # ReportActionBar (+LockBanner), LoadingOverlay, PdfPreview, ErrorBoundary,
                            # Toast, SWManager, ThemeContext, InstallPrompt, UpdatePrompt, TabBar,
                            # OnboardingTour, SortableList, ToggleGroup, SuggestInput, NotesList,
                            # PackageImportDialog, SectionNav, EmptyState, StorageAlerts,
                            # SectionCard, ListItemCard (+AddButton), ClientLocationFields
  reports/commissioning/    # StopsTable, NotesSection, Stat, EditStopModal (części Uruchomienia)
utils/
  storage.js                # raporty (localStorage per-klucz + cache + migracje)
  imageStore.js             # media w IndexedDB
  settings.js               # ustawienia
  useReportPage.js          # wspólny hook strony raportu (download/share/preview)
  useReportForm.js          # useReportState (start stanu) + useListField (dodaj/zmień/usuń pozycję)
  commissioningTime.js      # czas sesji Uruchomienia: dzień z pola daty, zmiana nocna, czasy trwania
  useAutoSave.js            # debounced autosave
  useWakeLock.js            # Screen Wake Lock (ekran nie gaśnie w sesji uruchomienia)
  validateReport.js         # walidacja przed eksportem + buildChecks (total/filled do wskaźnika)
  syncPackage.js            # paczki .suresync + helpery Web Share + canShareFiles
  pdfAttachment.js          # zaszywanie paczki w PDF (jsPDF) + odczyt (pdf.js)
  pdfjs.js                  # loadPdfjs(): jedyny import pdf.js (build legacy + adres workera)
  pdfGenerator.js           # barrel API generowania
  pdf/
    core.js                 # silnik PDF + prymitywy + buildReportPdf + makeReportGenerators
    service.js commissioning.js satfat.js
    fonts/roboto-regular.js roboto-bold.js   # font base64 (lazy)
  analyticsExport.js        # eksport analityczny: gwiazda → XLSX wielozakładkowy + JSONL
  reportMeta.js             # typy + strefy + słowniki klucz→etykieta (labels/ikony/akcenty)
  reportFields.js           # pola przekrojowe: reportClient/Location/TimeRange/Minutes
  reportNumber.js           # wspólny computeReportNumber(prefix,projekt,data,prev)
  time.js                   # nowHHMM + minutesBetween + durationLabel (jedno źródło)
  version.js                # APP_VERSION — jedno źródło numeru wersji
  text.js                   # slugify + formatBytes (współdzielone, bezzależnościowe)
  suggestions.js            # źródła autouzupełniania
  imageCompressor.js        # kompresja zdjęć
assets/logo.png
```

---

## 11. Build, testy, deploy

- **Dev:** `npm run dev` (Vite, port 5173). **Build:** `npm run build`.
  **Testy E2E:** `npm run test:e2e` (Playwright).
- **Smoke testy** (`tests/smoke.spec.js`, 61 testów; poniżej najstarsze, nowsze
  opisują nagłówki testów — przegląd 2026-11-30, usuwanie, pełna pamięć, listy SAT/FAT): ładowanie Home; serwisowy
  PDF z natywnym tekstem + polskie znaki; osobny PDF vs ZIP + załącznik dużych
  zdjęć; **eksport
  analityczny: zakładki XLSX + JSONL z wyliczonymi miarami** (dostępność, MTBF,
  MTTR, sumy sztuk, kilometry jako liczba, migracja klienta v3→v4, „puste ≠ 0");
  **uruchomienie: wznowienie maszyny po powrocie do raportu + tryb ręczny**;
  **tryb ręczny trzyma sesję w jednym dniu** (koniec nie ucieka o dobę);
  **pusty szkic nie trafia do bazy + „Odrzuć"**; **PDF z zaszytymi danymi:
  przenieś → wczytaj z powrotem**; **udostępnianie: typ pliku i payload share**;
  **plik do przenoszenia lekki mimo dużych zdjęć + import odtwarza zdjęcie
  w czystym kontekście**; podgląd PDF w apce
  renderuje strony. `beforeEach` wyłącza Web Share, by deterministycznie
  pojawiały się przyciski „Pobierz".
- **UWAGA przy uruchamianiu testów:** `npm run build && npm run test:e2e | tail`
  zwraca kod wyjścia z `tail`, NIE z Playwrighta — „exit 0" potrafi zamaskować
  padnięty test. Czytaj wiersz „N passed/failed" albo sprawdź `$LASTEXITCODE` /
  `PIPESTATUS` po samym Playwrightcie.
- **CI/CD:** GitHub Actions (Node 24) buduje, instaluje Chromium, uruchamia smoke testy i
  publikuje na GitHub Pages (deploy bramkowany testami).

---

## 12. Wersjonowanie

**Reguła:** każda zmiana kodu trafiająca do użytkownika MUSI podbić numer wersji
w **`src/utils/version.js`** (`APP_VERSION`, od v0.52 — przedtem stała siedziała
w `src/App.jsx`) **oraz** w `package.json`. Numer pokazuje `VersionBadge` w
nagłówku; służy użytkownikowi do potwierdzenia, że PWA pobrała aktualizację, a
eksport analityczny stempluje nim pliki.

**Aktualna wersja: v1.43.** Skrót ostatnich zmian:
- **v1.43** — poprawka v1.42: zdjęcie z legendą znaczników na stronie z
  nagłówkiem załącznika wypychało drugie zdjęcie na następną stronę (błąd
  zaokrąglenia rzędu 10⁻¹³ mm) — pół strony zostawało puste. Znów zawsze 2 na stronę (D29).
- **v1.42** — audyt v1.29, zakres D27: P2 (ostatnia pozycja). Edytor zdjęcia
  ma numerowane znaczniki („① Numer”) z opisem; w załączniku PDF pod zdjęciem
  legenda „1. opis” (tylko znaczniki z opisem). Numeracja z kolejności — po
  usunięciu, cofnięciu i ponownej edycji zawsze 1, 2, 3…
- **v1.41** — audyt v1.29, zakres D27: P13. „Udostępnij”/„Pobierz” w oknie
  podglądu PDF wysyłają dokładnie obejrzany plik, bez ponownego generowania.
  Raport zmieniony od otwarcia podglądu (np. w innej karcie) → podgląd
  oznaczony jako nieaktualny, przycisk go odświeża, nic nie wychodzi.
- **v1.40** — audyt v1.29, zakres D27: P14. Okno zatrzymania ma przycisk
  „Maszyna ruszyła”: koniec przestoju zapisuje się w tej chwili, a powód,
  komentarz i zdjęcia można uzupełnić potem bez wydłużania przestoju („Zapisz
  zatrzymanie”). „Cofnij — maszyna nadal stoi” przywraca pomiar. Stan wraca po
  przeładowaniu; karta trwającej sesji pokazuje wtedy „Sesja trwa”.
- **v1.39** — audyt v1.29, zakres D27: audyt-D9 i P6. Edytor zdjęcia i import
  paczki są oknami dialogowymi dla czytnika ekranu (fokus uwięziony, Escape,
  powrót fokusu — wspólny `useModalFocus`, też dla potwierdzeń i przewodnika);
  kolory w edytorze mają polskie nazwy, ikony nie wchodzą do nazw przycisków.
  Przewodnik: „Dalej” nie zmienia miejsca między krokami. Dotknięcie miniatury
  otwiera edytor, jak mówi Pomoc. P6: wszystkie przyciski edytora ≥ 44 × 44 px,
  paski z `safe-area`; te same rzędy, ciaśniejsze odstępy.
- **v1.38** — audyt v1.29, zakres D27: C4. Załącznik zdjęć w PDF-ie mieści
  zawsze 2 zdjęcia na stronę. Dawniej sprawdzenie miejsca zawyżało potrzebę
  o 2,5 mm i zdjęcie 4:3 z opisem (118 mm) zajmowało całą stronę. Teraz każde
  zdjęcie ma pół strony (na stronie z nagłówkiem załącznika — pół miejsca pod
  nim, ok. 1–4 % mniej); przy opisie do 2 linii rozmiar się nie zmienia, dłuższy
  opis zmniejsza zdjęcie. Nagłówek załącznika trzyma miejsce na pierwsze
  dostępne zdjęcie, nie zostaje sam na dole strony.
- **v1.37** — audyt v1.29, zakres D27: C5, reszta E6, P7. C5: dostępność %
  ((czas sesji − przestoje) / czas sesji) jako kafelek „Dostępność" na
  podsumowaniu uruchomienia i w PDF-ie; jedna funkcja `availabilityPct`
  (`commissioningTime.js`) liczy ją też dla eksportu analitycznego — wcześniej
  na zaokrąglonych minutach. Kafelki PDF zmniejszają font wartości, gdy się
  nie mieści. E6: trwająca sesja uruchomienia ma na kartach Startu i listy
  czerwony znacznik „Sesja trwa" / „Postój trwa" (`StatusBadge.jsx`) i jest
  przypięta na górze „Wróć do pracy". P7: strzałki, prostokąty, elipsy i linie
  mają kontrastową obwódkę (biała albo ciemna — ta, która mocniej odcina się
  od koloru kształtu) z wyborem Brak / Cienka / Gruba; pole `o` w kształcie.
  Kształty sprzed v1.37 (bez `o`) rysują się bez obwódki, jak zostały zapisane.
- **v1.36** — audyt v1.29, zakres D27: cztery małe błędy. C2: zdjęcie z
  uszkodzonym plikiem (nie wczytuje się albo jsPDF je odrzuca) ma w PDF-ie
  przekreśloną ramkę, w załączniku z napisem, a komunikat podaje ich liczbę
  (`brokenPhotos`) obok brakujących. D6: „Zapisz i wyjdź" przy konflikcie kart
  nie wychodzi po cichu (patrz §4). D7: usunięcie raportu kasuje pliki dopiero
  po usunięciu wpisu. D8: zmiana daty sesji zachowuje sekundy znaczników.
- **v1.35** — audyt v1.29, zakres D25: D5 układ na telefonie. Pasek górny
  raportu zawija się zamiast nachodzić („🗑 Odrzuć" na fazę sesji przy 375 px).
  Log zatrzymań poniżej 640 px to lista kart (godzina, czas, media, powód,
  komentarz, „✎ Edytuj" zawsze na ekranie) zamiast tabeli przewijanej w bok
  (`useMediaQuery`, renderowana jest tylko jedna wersja). W trakcie sesji, gdy
  duży stoper z „ZATRZYMANIE MASZYNY" schowa się pod nagłówkiem, pojawia się
  niski pasek ze stoperem i „⏸ ZATRZYMAJ" (`fixed`, bez przesuwania treści).
  Karty na Starcie i w liście raportów prowadzą klientem i projektem
  (`cardTitle`), numer raportu w drugiej linii.
- **v1.34** — audyt v1.29, zakres D25: A17 edytor zdjęć zwalnia płótna od razu
  (`releaseCanvas` / `releaseImage` w `imageScale.js`): starą bazę po kadrze
  i obrocie, zdekodowane 48 MP po pomniejszeniu, płótno wyniku przed kodowaniem
  czystej bazy (przy zapisie obok bazy żyje najwyżej jedno płótno), bazę i widok
  przy zamknięciu; miniatura (`compressImageFile`) zwalnia zdekodowany oryginał.
  Poprawka regresu z v1.30: „Zastosuj kadr" dostawał zdarzenie kliknięcia jako
  listę kształtów i rzucał wyjątek w połowie — baza była już przycięta, edytor
  zostawał w trybie kadru, a „Zapisz" przycinał drugi raz (zły fragment zdjęcia).
- **v1.33** — audyt v1.29, zakres D25: A16 zdjęcia, które kończą się wczytywać
  po kilku sekundach, trafiają do rekordu na jego najnowszym stanie — nie cofają
  tekstu innej obserwacji ani opisu zdjęcia; zatrzymanie ma `id` od otwarcia,
  więc zdjęcia dodane tuż przed „Zapisz i wznów" lądują w zapisanym zatrzymaniu,
  nie w następnym (`MediaUploader` oddaje zmiany jako funkcje, rodzic stosuje je
  przez `resolveUpdate`); A15 zapis adnotacji idzie pod nowe id w jednej
  transakcji (`putPhotoVersion`), pozycja przełącza się jednym zapisem, stare
  pliki idą do `queueMediaDelete`; błąd zapisu nic nie zmienia i zostawia
  edytor otwarty.
- **v1.32** — audyt v1.29, zakres D25: A12 edytor pokazuje komunikat, gdy zdjęcia
  nie da się wczytać; A13 plik z pustym MIME (Android) dostaje typ z rozszerzenia;
  A14 edycja na miniaturze (brak oryginału) zmienia tylko miniaturę, nie zapisuje
  jej jako oryginału do ZIP; A18 jedno otwarcie edytora naraz; C1 PDF z listy
  ostrzega o brakujących zdjęciach, a nakładka „Generowanie” (z-[90]) nie zasłania
  komunikatów; C3 „ZIP” raportu bez mediów idzie jako PDF z właściwym komunikatem;
  D3 (D26) data w nagłówku uruchomienia przesuwa sesję i zatrzymania; D4
  „Uzupełnij” z listy otwiera raport na sekcji z brakiem, uruchomienie ma cele
  `sec-header` / `sec-session`.
- **v1.31** — audyt v1.29, **pakiet B** (przenoszenie i kopie, D20): B1 układ
  współrzędnych adnotacji (`shapesSize`) — po PDF-ED strzałka trafia w to samo
  miejsce na pomniejszonej bazie; B2 „Nadpisz” plikiem lite bierze zdjęcie
  edytowane na drugim urządzeniu (inna miniatura = zdjęcie zmienione); B3 backup
  z brakującym zdjęciem nie melduje „gotowy” i nie stempluje daty; B4 PDF-ED niesie
  czas ostatniego zapisu (autozapis przed wysyłką), więc drugie urządzenie proponuje
  „Nadpisz”, nie „Pomiń”; B5 „Nadpisz” zapisuje zmienione pliki pod nowymi id, stare
  kasuje po udanym zapisie; B6 cache `medium` z rozmiarem źródła. Testy: 5 nowych
  (każdy pada na v1.30).
- **v1.30** — poprawki z audytu v1.29 (`AUDYT-2026-12-16.md`, decyzja D20):
  **pakiet A** — edytor zdjęć (A1–A11: kadr nie gubi adnotacji, blokada i
  wskaźnik zapisu, „Zapisz" z otwartym tekstem/kadrem, dotknięcie vs przeciągnięcie
  przy kształcie, kształty w obrębie zdjęcia, zoom po zmianie układu, font napisu
  niezależny od ekranu, cofanie przesunięcia przy pinch/pointercancel, grot krótkiej
  strzałki); usunięcie zatrzymania przez kolejkę kasowania z czystą bazą (A3, D9),
  „Anuluj zatrzymanie" z potwierdzeniem (A4). **audyt-D1** (D21): SAT/FAT — nowy
  test i wynik odbioru startują jako „nie oceniono" (ostrzeżenie „mimo to", w PDF
  „Nie oceniono", FPY bez nieocenionych); stare raporty bez zmian. **audyt-D2**
  (D22): powód zatrzymania pusty i wymagany. Testy: 13 nowych (każdy pada na v1.29).
- **v1.29** — SheetJS 0.18.5 → 0.20.3 z CDN SheetJS (`package.json` wskazuje
  tarball `cdn.sheetjs.com`, lockfile trzyma sumę `integrity`; w npm poprawek nie
  ma). **Nie** instalować `npm install xlsx` — wróciłoby 0.18.5; test pilnuje.
  `overrides`: `workbox-build` → `glob` 15 (luki glob/minimatch, tylko build;
  lista precache bez zmian). `npm audit`: 0. CI na Node 24.
- **v1.28** — pdf.js 3→6 (D14 wykonana): build `legacy` przez `utils/pdfjs.js`,
  worker `.mjs`; CVE-2024-4367 zamknięte wersją (opcja `isEvalSupported` już nie
  istnieje — test pilnuje wersji ≥ 4.2.67 i importu tylko z `legacy`). Import
  z PDF: `getAttachments()` zwraca `Map`, treść przez `getAttachmentContent(id)`.
  Znika opcjonalny `canvas` z pdf.js 3 i łańcuch `tar` w `npm audit`.
- **v1.27** — aktualizacja zależności (bez zmiany zachowania): jsPDF 2→4 i
  jspdf-autotable 3→5 (luki krytyczne); 14 PDF-ów z testów porównane przed/po —
  tekst i liczba stron identyczne, układ bez zmian. `PDF_DUMP_DIR=<katalog>`
  przy `npm run test:e2e` zapisuje kopie pobranych PDF-ów do takiego porównania.
  Vite 5→8 (rolldown) + `@vitejs/plugin-react` 5.2 + vite-plugin-pwa 2: podział na
  chunki przez `codeSplitting.groups` w `vite.config.js` (obiektowe `manualChunks`
  już nie działa); nowy test startu offline po instalacji SW. `sharp` (tylko testy) 0.35.
- **v1.26** — **wspólny szkielet formularzy** (przegląd §5, bez zmiany zachowania):
  `useReportState` i `useListField` (`utils/useReportForm.js`), `SectionCard`,
  `ListItemCard` + `AddButton`, `ClientLocationFields`; Uruchomienie podzielone —
  czas sesji w `utils/commissioningTime.js` (dzień zawsze z `time.js`, D4),
  części w `components/reports/commissioning/`. „Oznacz ukończony” w Uruchomieniu
  nie obiecuje już blokady edycji (tam jej nie ma).
- **v1.25** — pdf.js 3.x z `isEvalSupported: false` (obejście CVE, D14).
- **v1.24** — **usunięte moduły: testy prototypu, ticket z montażu, reklamacja**
  (człowiek 2026-12-16: „to decyzja ostateczna”). Zostały trzy typy dla klienta
  (serwis, SAT/FAT, uruchomienie); znikają strefa „Wewnętrzne”, segment stref na
  liście, rejestr ticketów XLSX, kolumny/arkusze tych typów w eksporcie
  analitycznym, kategorie ticketu i e-mail zakupowca w Ustawieniach. Stare raporty
  tych typów zostają w pamięci urządzenia i w pełnym backupie, ale nie na listach;
  import paczki pomija je z komunikatem. Testy: 2 nowe (ukrycie + import).
- **v1.22–v1.23** — ticket: „📨 Wyślij do konstruktora” (usunięte w v1.24).
- **v1.21** — **szybki ticket z montażu z punktami**: ticket to lista punktów
  (zdjęcie + opis głosem + istotność), „+ Dodaj kolejny punkt”; etap domyślnie
  „Montaż”, ostatnie numery projektów jako przyciski, kategoria jako przyciski;
  kategoria, skutek i wnioski opcjonalne i zwinięte w „Więcej szczegółów”.
  Wymagany tylko numer projektu i jeden punkt z opisem lub zdjęciem. PDF: tabela
  „Punkty do poprawy”, puste sekcje pominięte. Rejestr XLSX: wiersz = punkt
  („LL-… #1”, „#2”). Stare tickety (jeden opis) czytane jako jeden punkt
  (`lessonPoints()` w `reportFields.js`).
- **v1.19** — adnotacje na zdjęciach 48 MP (P5): edytor pracuje na kopii
  pomniejszonej do limitu canvasu iOS, więc „Zapisz” działa; błąd zapisu daje
  komunikat zamiast cichej utraty adnotacji.
- **v1.18** — PDF dla klienta (P8, P6): sam PDF nie odsyła już do paczki ZIP
  ani nie ma martwych linków do wideo; długa nazwa pliku albo numer bez spacji
  nie miażdży sąsiednich kolumn tabeli i nie wjeżdża na logo.
- **v1.17** — dwie karty z tym samym raportem (W7): karta bez niezapisanej
  edycji wczytuje wersję z innej karty, a przy równoczesnej edycji baner pyta,
  która wersja zostaje — wcześniej ostatni zapis nadpisywał cały raport (§4).
- **v1.16** — „✉️ Wyślij mailem" widoczny na każdym urządzeniu (L7/A4): Edge
  i Chrome na Windows umieją udostępniać pliki, więc przycisk znikał tam, gdzie
  był najbardziej potrzebny; teraz z udostępnianiem PDF idzie jako załącznik,
  a błąd okna udostępniania kończy się pobraniem z potwierdzeniem (§7).
- **v1.15** — odporność (przegląd 2026-11-30, W8–W9): „Wymuś odświeżenie" najpierw
  sprawdza, czy serwer odpowiada — bez sieci nic nie kasuje i mówi o tym (W8);
  ekran błędu ma przycisk „Zapisz kopię wszystkich raportów" (gdy pełna kopia
  padnie — awaryjny plik `.json` z tekstem raportów), a wyjątek na jednej stronie
  nie zabiera nagłówka; zmiana trasy zeruje błąd (W9).
- **v1.14** — poprawki z audytu P1/P3/P4: załącznik zdjęć numeruje po pełnej liście
  (jak pliki w ZIP-ie) i pokazuje zdjęcie niedostępne na urządzeniu zamiast je pomijać;
  reklamacja mówi o częściowym braku zdjęć; ZIP dostaje `UWAGA-brakujace-zdjecia.txt`;
  ostrzeżenie o brakach pojawia się przed udostępnieniem; downsample zwalnia canvas
  i bitmapę od razu (Safari); filtr znaków porządkuje spacje tylko wokół usuniętego emoji.
- **v1.13** — poprawki z audytu diffu v1.12 (A1–A8): szybki PDF z listy raportów
  przechodzi tę samą blokadę braków krytycznych; zmiana daty nagłówka o +1 dzień
  przenosi zmianę nocną w całości; godzina zatrzymania po północy trafia na
  następny dzień sesji; `emailReport` przy błędzie okna udostępniania przechodzi
  do potwierdzenia załącznika (ta gałąź jest dziś nieosiągalna — przycisk „Wyślij
  mailem" widać tylko bez udostępniania plików); numer raportu, który już
  istnieje (także duplikat sprzed v1.12), nie dostaje `-2` przy edycji nagłówka;
  konflikt importu bez czasów edycji domyślnie daje kopię; podpowiedzi km
  akceptują przecinek, a same spacje nie dają „0 km".
- **v1.12** — import i reguły (przegląd 2026-11-30, partia 3): walidacja
  i migracja przy imporcie, zachowany czas edycji (W3–W5, §4); **braki
  krytyczne blokują PDF dla klienta, mail i „Oznacz ukończony"** (numer raportu,
  data, w serwisie godziny i odbiór prac, w uruchomieniu poprawny przedział
  sesji; reszta braków nadal „Pobierz mimo to", L4); licznik w numerze raportu
  `-2`, `-3` przy tym samym typie, projekcie i dniu (L5); uruchomienie: pole
  „następnego dnia (zmiana nocna)", korekty godzin i daty je zachowują (L2);
  serwis: ostrzeżenie przy wizycie > 14 h (L3), km z przecinkiem, pole bez
  minusa (L8); wyszukiwarka „ł"→„l" (L6); „Wyślij mailem" udostępnia PDF jako
  załącznik, a bez tego wymaga potwierdzenia ręcznego załączenia (L7).
- **v1.9–v1.11** — naprawy utraty danych, PDF i data lokalna oraz poprawki
  z audytu (opis w §4 „Ochrona przed utratą danych").
- **v1.8** — **nazwa odróżnia plik roboczy od dokumentu dla klienta**: „Przenieś
  na inne urządzenie" daje plik z sufiksem `-ED` (+ znacznik
  w `keywords` PDF-a). Do v1.7 plik z danymi i czysty dokument nazywały się
  identycznie, więc nadpisywały się w jednym folderze; przy planowanej
  archiwizacji w folderze projektu (przepływ nad skrzynką pocztową) nie było
  czym odsiać wersji roboczych od dokumentów wychodzących do klienta. Reguła
  archiwizacji ma być LISTĄ DOZWOLONYCH (prefiks numeru raportu + `.pdf`, bez
  `-ED`), nie listą zakazanych — nowy typ eksportu ma być domyślnie
  ignorowany. Import działa po sygnaturze, nie po nazwie.
- **v1.7** — **„💾 Zapisz do Plików" dla pliku z danymi**: na iPhonie Teams nie
  przyjmuje pliku podanego wprost z przeglądarki, ale przyjmuje ten zapisany na
  dysku (udostępnianie z aplikacji Pliki działa). „🔄 Przenieś na inne
  urządzenie" na telefonie tylko udostępniało, więc jedyna działająca droga była
  dla tego pliku zamknięta. Nowy przycisk (tylko gdy Web Share dostępny) zapisuje
  ten sam plik lokalnie; komunikat mówi, co zrobić dalej. Pomoc i §13 opisują
  pełną diagnozę. Patrz §7, §13.
- **v1.6** — **plik do przenoszenia mieści się w mailu**: zaszyta paczka szła
  z pełnowymiarowymi oryginałami zdjęć i wideo, więc raporty przekraczały 20 MB
  (limit załącznika). Nowy profil `lite` (tylko builder `transfer`): zdjęcia
  w rozdzielczości raportu, bez wideo, oryginał gdy przeskalowanie nie pomaga.
  Zmierzone 7,56 MB → 1,56 MB; komunikat podaje rozmiar i pominięte filmy, okno
  importu ostrzega o brakujących wideo. Downsample wydzielony do
  `utils/imageScale.js`. „📦 ZIP" i backup nadal pełne. Patrz §7.
- **v1.5** — **fix listy aplikacji w oknie udostępniania iOS**: plik szedł do
  `navigator.share` z typem `application/zip` niezależnie od tego, czym był, więc
  PDF z „Przenieś na inne urządzenie" trafiał do UTI `public.zip-archive` i znikał
  z listy Teams/Outlooka. Typ MIME wyprowadzany jest teraz z rozszerzenia
  (`mimeForFilename`), a payload zostaje wyłącznie plikiem. Nowy smoke test
  przechwytuje payload `navigator.share`. Szczegóły w §7 i §13.
- **v1.4** — **PDF z zaszytymi danymi**: „🔄 Przenieś na inne urządzenie" daje
  jeden plik, który jest naraz dokumentem i źródłem do edycji (paczka
  `.suresync` jako załącznik PDF; odczyt przez pdf.js `getAttachments`).
  Koniec z dwoma plikami na to samo i z proszeniem montera o ponowny eksport,
  gdy przysłał sam PDF. Import przyjmuje PDF i stare paczki. Szczegóły w §7.
- **v1.3** — **„Lekcja projektowa" → „Ticket z montażu (Lesson Learned)"** i
  **chudy nagłówek** tego typu: numer projektu + opcjonalne **numery części**
  (`partNos`, lista z podpowiedziami z historii), bez nazwy projektu, maszyny i
  klienta. Zmiana nazwy to wyłącznie warstwa etykiet — klucz `lesson` i prefiks
  `LL-` zostają. `Header` dostał `showProject`/`showMachine` + slot `extra`,
  rejestr XLSX kolumnę „Numery części" (arkusz „Tickety z montażu"), eksport
  analityczny `numery_czesci`, a wyszukiwarka indeksuje numery części.
  Szczegóły w §5.
- **v1.2** — **pusty szkic nie trafia do bazy** (zgłoszenie: przypadkowe
  kliknięcie „Nowy raport" zostawiało wpis na stałe — wystarczyło jedno tapnięcie
  w przełącznik). `isBlankReport` + bramka w `useAutoSave`, wskaźnik „Szkic — nie
  zapisany", przycisk **„🗑 Odrzuć"** w nowym wspólnym `ReportTopBar` (koniec
  powtórzonego górnego paska w 6 typach) oraz **„🧹 Usuń puste szkice (N)"** w menu
  ⋯ do sprzątnięcia starych widm. Szczegóły w §8.
- **v1.1** — **fix przeliczania czasu w trybie ręcznym + jawna data sesji**.
  Ręczne godziny mogły wskazać czas pracy o dobę za długi (31:25:00 zamiast
  07:25:00), bo koniec wcześniejszy od startu był po cichu przesuwany na kolejny
  dzień, a pole czasu przechodzi przez stany pośrednie w trakcie pisania. Teraz:
  pole **Data** w karcie godzin (zmiana przenosi całą sesję razem z
  zatrzymaniami), dzień zawsze z pola (nigdy dziedziczony), koniec przed startem
  = ostrzeżenie zamiast korekty, a raporty ręczne z v1.0 naprawiają się przy
  otwarciu. Szczegóły w §5.
- **v1.0** — **tryb ręczny raportu uruchomienia + koniec pułapki „maszyna
  zatrzymana"**. (1) Szkic trwającego zatrzymania przeniesiony z `useState`
  modala do `report.activeStop`, a modal stał się pochodną danych — powrót do
  raportu w fazie `stopped` odtwarza przycisk „Zapisz i wznów maszynę" (zgłoszone
  z terenu: raport bez możliwości wznowienia maszyny). (2) **Tryb ręczny**
  (`manual`) — dyskretny kafelek pod przyciskiem START: godziny sesji i
  zatrzymania wpisywane z ręki, znacznik „wypełniony ręcznie" w podsumowaniu, PDF
  i eksporcie. (3) Karta godzin sesji w każdym podsumowaniu (korekta po awarii),
  ręczne zatrzymania także po zakończeniu sesji i liczone od początku sesji, nie
  od „teraz". Nowy smoke test odtwarza oba scenariusze. Szczegóły w §5.
- **v0.53** — **kilometry dojazdu w raporcie serwisowym** (`visit.travelKm`):
  pole liczbowe (nie suwak — wartość rozliczeniowa musi być dokładna co do
  kilometra), a wygodę robią chipy z historii per klient (`suggestTravelKm`).
  Echo obok czasu wizyty, czwarta
  komórka w wierszu godzin w PDF, kolumna `Dojazd [km]` w eksporcie
  analitycznym, zachowywane przy duplikowaniu wizyty. Bez migracji — pole
  opcjonalne, poza bramką kompletności. Szczegóły w §5.
- **v0.52** — **wykorzystanie danych z raportów**: (1) **eksport analityczny**
  (`analyticsExport.js`) — cała baza jako gwiazda: tabela faktów + 8 tabel-dzieci,
  XLSX wielozakładkowy z autofiltrem i zakładką `Info` oraz JSONL dla Power BI;
  wyliczane miary (dostępność, MTBF, MTTR, FPY, sumy sztuk, liczniki zdjęć);
  wejście z menu ⋯ → sekcja „Analiza"; (2) **domknięcie luk w danych**, bez
  których analiza była niemożliwa: `supplier` w reklamacji (Pareto dostawców),
  `parts[].qty` w serwisie (sztuki, nie wystąpienia), **klient/lokalizacja w
  `header` dla wszystkich typów** (migracja `SCHEMA_VERSION` 3→4 + `reportFields.js`),
  godziny odbioru w SAT/FAT i testu w prototypie; (3) dedup arytmetyki czasu do
  `utils/time.js` (były trzy kopie) i numeru wersji do `utils/version.js`;
  (4) słowniki klucz→etykieta w `reportMeta.js`. Nowy smoke test pilnuje wyliczeń.
- **v0.51** — **uporządkowanie ekranu głównego i listy** (aplikacja rosła przez
  dodawanie — każda nowa funkcja dostawała stały wiersz nad treścią). Zasada:
  **miejsce = częstotliwość użycia**. Start: „+ Nowy raport" i 3 skróty typów na
  górze, „Wróć do pracy" = 3 ostatnie raporty, metryki miesiąca zdegradowane do
  jednego wiersza na dole. Raporty: lista widoczna od razu (z 8–11 wierszy chromu
  zostały 3), filtry zwinięte za „Filtry (N)", a import/backup/rejestr/zaznaczanie
  przeniesione do menu ⋯ w nagłówku. Nowe: `TYPE_SHORT` w `reportMeta.js`.
- **v0.50** — pakiet **UX/UI polish**. Menu ⋯ na kartach listy (Duplikuj/Usuń
  schowane — bezpieczniejszy „Usuń"). Modale dostępne (role=dialog, aria-modal,
  autofocus, Escape, pułapka Tab). Toasty przeniesione na dół (bliżej kciuka) +
  `aria-live`. Ujednolicony pusty stan (`EmptyState`) na Start i Raportach.
  Dark-warianty chipów priorytetu/istotności (serwis, lekcja). Większe cele
  dotykowe (chipy filtrów, ✕ wyszukiwarki) + etykieta wyszukiwarki. Instrukcja
  „Dodaj do ekranu głównego" na iOS (Safari nie ma zwykłej instalacji).
- **v0.49** — pakiet **teren / mniej pisania (część 2)**. Dyktowanie
  (`MicInput`) w opisowych polach jednoliniowych: kryterium akceptacji SAT/FAT,
  komentarz punktu prototypu, komentarz części serwisu. Ręczne dodanie
  zatrzymania w raporcie uruchomienia („+ Dodaj zatrzymanie ręcznie") — gdy
  inżynier zapomni kliknąć na żywo; tworzy rekord i otwiera modal korekty
  czasu/powodu.
- **v0.48** — pakiet **teren / mniej pisania (część 1)**. Live wskaźnik
  kompletności w pasku sekcji: pasek postępu + „Brakuje N · X/Y" (lub
  „✓ Kompletny"), tapnięcie skacze do pierwszego braku — z tego samego źródła
  co walidacja przy pobieraniu. Wake Lock w sesji uruchomienia — ekran nie
  gaśnie podczas obserwacji z live-timerem.
- **v0.47** — pakiet **bezpieczeństwa danych**. Autosave przy pełnej pamięci
  już nie „udaje sukcesu" — pojawia się czerwony baner „Pamięć pełna" z
  przyciskiem backupu (wcześniej zmiany ginęły po reloadzie). Pulpit
  przypomina o backupie (≥3 raporty i brak kopii / >14 dni) i ostrzega przy
  >85% zapełnienia. Osierocone zdjęcia w IndexedDB są sprzątane przy starcie
  (usunięcie zdjęcia z raportu kasowało dotąd tylko wpis, nie plik). Nazwa
  backupu zawiera godzinę (koniec kolizji kilku kopii tego samego dnia).
- **v0.46** — **nie-destrukcyjna re-edycja adnotacji**. Po wyjściu z edytora
  można wrócić i poprawić/usunąć naniesione uwagi. Zamiast nadpisywać oryginał
  spłaszczonym obrazem, apka trzyma trzy artefakty: `originalId` (spłaszczony —
  do ZIP/PDF), `editBaseId` (czysta baza) i `shapes` (wektorowe adnotacje).
  Ponowne otwarcie wczytuje czystą bazę i przywraca edytowalne kształty. Naprawia
  też rysowanie poza obrazem (w ciemnym pasie) — punkty są klamrowane do kadru,
  więc adnotacje nie znikają z eksportu. Uwaga: zdjęcia zaadnotowane przed v0.46
  mają uwagi wtopione na stałe (nowe są w pełni edytowalne).
- **v0.45** — **nowy edytor zdjęć** (pełny rewrite `PhotoAnnotator`). Kształty
  w współrzędnych obrazu + transformacja widoku → **zoom (szczypanie / kółko /
  narzędzie 🖐) i przesuwanie** dla precyzyjnych adnotacji na zdjęciach z
  telefonu; **undo/redo** całej historii (`useReducer`) zamiast zepsutego
  „Cofnij"; **tekst w miejscu** (nakładka `textarea`) zamiast `window.prompt`;
  **kadrowanie** i **obrót 90°** (transformują też adnotacje); **jakość** —
  PNG zapisywany bezstratnie, JPEG 0.92, brak degradacji przy wielokrotnej
  edycji; Toast/Confirm zamiast `alert/confirm/prompt`.
- **v0.44** — **refaktoryzacja i optymalizacja** (audyt 3 obszarów; netto −194
  linie). Martwy kod: usunięty łańcuch `buildLinkMaps/photoMap/target` (core +
  6 modułów PDF), nieużywane eksporty (`collectPhotoIds`, `getImage/getVideo`,
  `suggestActionDescriptions`, `fmtSize`), devDep `ffmpeg-static`. Dedup do
  jednego źródła: `utils/reportNumber.js` (`computeReportNumber`), `utils/text.js`
  (`slugify` + `formatBytes`), `ROLE_OPTIONS`/`TYPE_ICONS`/etykiety z
  settings|reportMeta. Bugi: `useAutoSave` nie bumpuje `updatedAt` przy samym
  otwarciu (dirtyRef), guardy uczestników SAT/FAT, `imageStore.openDb`
  onblocked/onversionchange, `PackageImportDialog` `Wrap` poza renderem +
  etykiety lesson/complaint, ochrona ręcznego numeru w serwisie/lekcji. Perf/a11y:
  useMemo liczników (prototyp/SAT-FAT), `aria-pressed`/`role=status`.
- **v0.43** — **fix niezawodnej aktualizacji PWA na telefonie**: `checkForUpdate`
  czeka aż nowy SW faktycznie się zainstaluje (nasłuch `statechange`, do 15 s)
  zamiast sztywnych 1,2 s (na wolnym mobile dawało fałszywe „aktualna");
  `forceUpdate()` — „Wymuś odświeżenie" czyści cache i przeładowuje (ratunek dla
  upartej PWA na iOS; dane w IndexedDB nietknięte); `VersionBadge` proponuje je,
  gdy check nic nie znajdzie; zapasowy reload w `updateNow`.
- **v0.42** — **nowy interfejs** (hybryda „tab bar + strefy"): dolny pasek
  nawigacji `Start / 🗂 Raporty / Pomoc` (`TabBar`, safe-area, ukryty w
  formularzach); **strefy typów** — 🏢 Dla klienta (niebieski: serwis, SAT/FAT,
  uruchomienie) i 🔒 Wewnętrzne (fiolet: prototyp, lekcja, reklamacja) w
  `reportMeta.js`; **Start** = lekki pulpit (powitanie, statystyki, „+ Nowy",
  „ostatnio edytowany"); **Raporty** = pełna lista z segmentem stref,
  kolorowanymi chipami i akcentem na kartach; wybór typu w dwóch strefach;
  `Home.jsx` → `Start.jsx` + `Reports.jsx`.
- **v0.41** — rejestr lekcji **w aplikacji**: przy filtrze „🎓 Lekcja" kontekstowy
  wiersz podfiltrów (kategoria z danych + istotność) — przeglądasz rejestr bez
  Excela; w multi-select przycisk „📊 Rejestr" eksportuje XLSX **tylko z
  zaznaczonych** lekcji. `clearAllFilters()`, `handleExportRegister(subset)`.
- **v0.40** — nowy, 6. typ raportu **„Lekcja projektowa"** (feedback błędów do
  konstrukcji / Lessons Learned): kontekst, opis błędu + zdjęcia, kategoria
  (konfigurowalna) + istotność, skutek, wnioski (`NotesList`); auto-numer `LL-`;
  karta PDF. **Eksport rejestru wszystkich lekcji do XLSX** (SheetJS, leniwie,
  poza precache) — filtrowalna „baza" bez backendu. Kategorie edytowalne w
  Ustawieniach. 5. smoke test (karta PDF + XLSX). Świadoma decyzja: bez integracji
  SharePoint na teraz (`registerExport.js`, `pdf/lesson.js`, `LessonReport.jsx`).
- **v0.39** — pakiet UX: chipy autouzupełniania (`SuggestInput` przepisany na
  tapowalne podpowiedzi z historii), domyślny autor + rola w Ustawieniach
  (prefill), „⏱ Teraz" przy godzinach serwisu, **auto-numer dla wszystkich typów**
  (`PRT-`, `FAT-`/`SAT-`), konfigurowalne powody zatrzymań, „✉️ Wyślij mailem"
  (desktop), karta na Home → „📄 PDF", koniec podwójnej daty w nazwie pliku
  (`fileBase`), sekcja Teams/OneDrive w Pomocy, mikrofon w prototypie, SAT/FAT
  „Wnioski" → `NotesList` (schemat 2→3), poprawka walidacji („Numer projektu").
- **v0.38** — rekomendacje serwisu oraz obserwacje/wnioski uruchomienia jako
  **powtarzalne rekordy** (przycisk „+ Dodaj", jak obserwacje serwisu); wspólny
  komponent `NotesList`; `SCHEMA_VERSION` 1→2 (migracja pól-stringów na listy).
- **v0.37** — numer raportu uruchomienia auto (`URU-`) jak w serwisie; „💾 Zapisz
  PDF na urządzenie" w każdym raporcie; **usunięte hiperłącza ze zdjęć** w PDF
  (zostaje link nazwy wideo); liczba osób obecnych na serwisie (`visit.attendees`).
- **v0.36** — refaktoryzacja: fabryka `makeReportGenerators` usuwa powtarzalny
  boilerplate build* w 5 modułach PDF; pełny audyt obecności funkcji
  v0.32–v0.35 we wszystkich typach; ten dokument.
- **v0.35** — podgląd PDF w aplikacji (pdf.js → canvas).
- **v0.34** — udostępnianie wprost do Teams/Maila (Web Share) + osobne buildery
  `{blob,filename}`.
- **v0.33** — osobny przycisk „Pobierz PDF" obok ZIP + załącznik dużych zdjęć.
- **v0.32** — raport uruchomienia: obserwacje na bieżąco + edycja/usuwanie
  rekordów zatrzymań.
- **v0.31** — PDF jako natywny, kopiowalny tekst (jsPDF + Roboto).
- **v0.30** — pakiet niezawodności/wydajności/struktury (ErrorBoundary, storage
  per-klucz, cache medium-res, hook `useReportPage`, smoke testy w CI, lock
  ukończonych, statystyki + multi-select na Home).
- **v0.1–v0.29** — pełna historia w pamięci asystenta
  (`suresolutions_report_app_versioning.md`).

---

## 13. Znane ograniczenia

- **Teams w oknie udostępniania iOS.** System dobiera aplikacje po zarejestrowanym
  **typie pliku** (UTI wyprowadzanym z MIME), a nie po rozszerzeniu w nazwie —
  dlatego `mimeForFilename` w `syncPackage.js` musi zwracać prawdę o pliku
  (v1.5 naprawia PDF ogłaszany jako ZIP). Do payloadu `navigator.share` nie
  dokładamy `title`/`text`, bo rozszerzenia deklarujące „dokładnie jeden plik"
  wypadają wtedy z listy. Pozostała część jest **poza aplikacją**: aplikacja musi
  być włączona w rzędzie ikon („Więcej"), a Teams i tak bywa kapryśny — obejście
  to „Zapisz w Plikach" → OneDrive → załącznik z OneDrive w Teams, albo Outlook.
  **Rozpoznane na urządzeniu (2026-09-01), pełna diagnoza:** na iPhonie Teams
  **nie pojawia się przy udostępnianiu wprost z aplikacji** — ani PDF-a, ani
  linku z Safari — natomiast **pojawia się przy udostępnianiu tego samego pliku
  z aplikacji Pliki**. Outlook i OneDrive są widoczne w obu przypadkach; na
  Androidzie i na komputerze udostępnianie do Teams działa wprost. Restart,
  odciążenie i przeinstalowanie Teamsa nie zmieniły nic. Wniosek: rozszerzenie
  udostępniania Teamsa przyjmuje **plik leżący na dysku**, a nie dane podane
  z pamięci przeglądarki (tak Safari przekazuje `File` z Web Share) — i tego
  **nie da się obejść kodem**, bo o opakowaniu decyduje Safari, nie aplikacja.
  Odpowiedź produktowa (v1.7): na telefonie każdy artefakt musi mieć drogę
  **zapisu**, nie tylko udostępnienia — PDF miał ją od dawna („💾 Zapisz PDF na
  urządzenie"), plik z danymi dostał **„💾 Zapisz do Plików"**. Instrukcja dla
  terenu: zapisz → otwórz Pliki → udostępnij z Plików → Teams. Kanał bez objazdu:
  **Outlook** (dlatego v1.6 pilnuje wagi pliku). Trwałe rozwiązanie dla Teams =
  wysyłanie **linku** z SharePointa zamiast pliku, czyli integracja z Graph (§14).
- **Teams na iOS — „Nie można przekazać pliku".** To problem **Teams / Microsoft
  365 (OneDrive)**, NIE aplikacji — powtarza się nawet przy ręcznym załączaniu
  zapisanego pliku w Teams. Teams wrzuca pliki z czatu do OneDrive nadawcy; bez
  działającego/licencjonowanego OneDrive upload się nie powiedzie. Dodatkowo
  Teams często **nie pojawia się** w oknie udostępniania iOS dla plików (jego
  ograniczenie). Obejścia: wysyłka **mailem (Outlook)** lub link z OneDrive;
  docelowo naprawa OneDrive przez admina M365.
- **Podgląd offline / eksport XLSX offline** — pdf.js oraz SheetJS (`xlsx`)
  ładują się online przy pierwszym użyciu (świadomie poza precache). Offline
  podgląd/eksport rejestru pokaże błąd; sama praca nad raportami działa offline.
- **Duże raporty** — wiele zdjęć w załączniku zwiększa rozmiar PDF (kompromis:
  samowystarczalny plik vs waga). PDF **z danymi** (§7) niesie dodatkowo paczkę,
  ale od v1.6 w profilu `lite` (zdjęcia w rozdzielczości raportu, bez wideo), więc
  mieści się w załączniku maila. Pełne oryginały i filmy przenosi „📦 ZIP"
  albo backup — i te nadal mogą przekroczyć limity poczty.
- **Załącznik z danymi ginie przy przepisaniu PDF-a** — „drukuj do PDF",
  kompresory i część komunikatorów zapisują plik od nowa i wyrzucają
  załączniki. Wtedy zostaje sam dokument (import powie o tym wprost).
  Poczta i Teams przekazują plik bez zmian.
- **Przejście między dwoma raportami samą zmianą hasha** (`#/typ/id1` → `#/typ/id2`
  wpisane w pasku adresu) nie przemontowuje komponentu, więc zostaje stan
  poprzedniego raportu. Z poziomu UI nie da się tego zrobić — do innego raportu
  wchodzi się przez listę, która najpierw odmontowuje stronę — ale w testach
  wymaga to `page.reload()`. Docelowo `key={reportId}` na stronach raportów.
- **Dane lokalne** — wyczyszczenie danych przeglądarki = utrata raportów.
  Do przenoszenia służy PDF z zaszytymi danymi (§7), do backupu całej bazy
  paczka `.suresync`. iOS Safari potrafi czyścić
  IndexedDB po ~7 dniach nieużywania, chyba że PWA jest dodana do ekranu głównego.
- **Voice-to-text** wysyła audio do serwera przeglądarki (Google/Apple/MS);
  Firefox nie wspiera Web Speech API (graceful fallback).
- **Jakość analityki zależy od słowników, nie od formatu eksportu.** Klient,
  maszyna i nazwa części to nadal **wolny tekst** z
  podpowiedziami z historii — „BSH", „BSH Rzeszów" i „bsh" policzą się jako trzy
  różne wartości. Eksport przycina spacje, ale nie scala wariantów. Wnioski:
  (1) korzystaj z podpowiedzi zamiast wpisywać od nowa, (2) na wskaźnikach
  słownikowych (powody zatrzymań) można polegać,
  bo pochodzą z list w Ustawieniach, (3) na polach opisowych — nie.

---

## 14. Kierunki rozwoju (opcjonalne)

- **Integracja z SharePointem** — apka po zakończeniu raportu wrzucałaby PDF/ZIP
  na firmowy SharePoint (MS Graph). Wymaga rejestracji w Entra ID — instrukcje w
  `INSTRUKCJA-ENTRA.md`, plan w `PLAN-SHAREPOINT.md`. Najmniej inwazyjny backend
  (używa istniejącego M365, dane nie wypływają na zewnątrz).
- **Analiza danych — wątek ZAMKNIĘTY na Fazie A+B (v0.52).** Plan miał cztery
  fazy; wdrożone zostały dwie pierwsze (eksport + domknięcie pól), a kolejne
  **odłożone decyzją użytkownika (2026-07-29: „na razie kończymy z opcją
  analizy")**. Nie są porzucone — czekają na sygnał z realnego użycia eksportu:
  - **Faza C — pulpit „Analiza" w apce**: 4–5 kafli liczonych lokalnie
    (dostępność uruchomień, Pareto zatrzymań, godziny per klient). Uzasadnienie: eksport do Excela to friction — w terenie
    nikt go nie zrobi. Dane są już policzone w `analyticsExport.js`, więc pulpit
    to głównie warstwa prezentacji.
  - **Faza D — Power BI nad folderem w OneDrive/SharePoint**: kolejne pliki
    `analiza-raportow_*.xlsx`/`.jsonl` układają się w szereg czasowy (nazwa z
    datą i godziną, nic się nie nadpisuje); Power BI ma konektor „Folder". To
    plik w chmurze, nie backend, więc nie łamie architektury klient-only.
  - **Słowniki zamiast wolnego tekstu** dla klienta i maszyny (patrz §13) — warunek, żeby liczby z pól opisowych były
    wiarygodne. Najtańszy krok, gdyby pierwszy eksport pokazał rozjechane
    warianty nazw.
  Naturalny moment powrotu: po pierwszym eksporcie na realnych danych — wtedy
  wiadomo, których przekrojów faktycznie brakuje (i czy nie trzeba raczej
  poprawić kolumn niż budować pulpit).
- **Wczytywanie raportu wprost z udostępniania** (PWA `share_target` /
  `file_handlers`) — „udostępnij PDF → Raporty SURE" zamiast zapisz-i-wybierz.
  Działa na Androidzie; iOS tego nie wspiera, więc zysk byłby połowiczny.
- **Subset fontu Roboto** (~168→60 KB) — mikrooptymalizacja precache.
- **Przełącznik „dołączaj duże zdjęcia do PDF"** / limit rozdzielczości
  załącznika — gdyby waga PDF była problemem.
- **Wyjście z architektury** (mały backend / sync) — tylko po wyraźnej decyzji,
  gdy obecny model klient-only realnie zacznie blokować pracę zespołu.

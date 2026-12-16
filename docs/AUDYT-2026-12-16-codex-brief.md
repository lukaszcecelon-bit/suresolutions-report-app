# Brief

## Rola i zasady (stałe)

Jesteś niezależnym recenzentem. Pracujesz **wyłącznie na materiale z tego briefu** (bez sieci, bez czytania plików).

- Nie zgaduj. Jeśli czegoś brakuje do rozstrzygnięcia — wpisz to w `BRAKUJE`, nie uzupełniaj z pamięci.
- Każde twierdzenie o kodzie cytuj jako `plik:linia` (numery linii w wyciągu = numery w oryginale).
- Oddziel **dowód** (co wynika wprost z materiału) od **domysłu**; domysł oznacz `DO_ROZSTRZYGNIECIA`.
- `ZABLOKOWANE` jest poprawnym wynikiem, jeśli zadania nie da się wykonać uczciwie — podaj powód.
- Cały raport ma być w **ostatniej wiadomości** (zapisywana jest tylko ona). Pisz po polsku.

## Format wyniku (stały)

```
STATUS: GOTOWE | ZABLOKOWANE | DO_ROZSTRZYGNIECIA
ZNALEZISKA:            # błędy i ryzyka, od najpoważniejszych; najwyżej 40
  - id: Z1
    obszar: zdjecia | ux | kod | pdf | dostepnosc | wydajnosc
    gdzie: plik:linia
    co: jedno zdanie
    dowod: cytat albo rozumowanie z materiału
    scenariusz: konkretne kroki/urządzenie → zły wynik
    waga: krytyczne | istotne | drobne
    czego_nie_dowodzi: jedno zdanie
PROPOZYCJE:            # ulepszenia (nie błędy), od największej wartości dla użytkownika; najwyżej 20
  - id: P1
    obszar: zdjecia | ux | ...
    co: jedno zdanie
    dlaczego: jaki problem użytkownika rozwiązuje (oparty na materiale)
    gdzie_w_kodzie: plik:linia (punkt zaczepienia)
    koszt: maly | sredni | duzy
    ryzyko: jedno zdanie
OCENA_SILNIKA_ZDJEC: 5–10 zdań: architektura, jakość wyniku, wydajność na iPhonie, największa słabość, czy przepisywać czy poprawiać
BRAKUJE: lista rzeczy spoza materiału, bez których nie da się rozstrzygnąć (albo „nic")
```

## Cel (zmienne)

Niezależny audyt aplikacji „Raporty SURE” (wersja 1.29, na produkcji, uważana za dopracowaną): znaleźć to, co
realnie przeszkadza w pracy w terenie, błędy, które jeszcze się kryją, i ulepszenia warte zrobienia —
**ze szczególnym naciskiem na silnik edycji/adnotacji zdjęć**.

Kontekst produktu: PWA w 100% kliencka (React 18 + Vite 8 + Tailwind 3, localStorage + IndexedDB, bez backendu
i logowania). Używana głównie na **iPhonie (Safari / PWA z ekranu głównego)** przez inżynierów serwisu w terenie
(hala, rękawice, słabe światło, jedna ręka), także na komputerze. Trzy typy raportów dla klienta: uruchomienie
maszyny (timer + zatrzymania), serwis, odbiór SAT/FAT. Zdjęcia i wideo → IndexedDB; adnotacje na zdjęciach;
PDF generowany w przeglądarce (jsPDF + autotable), podgląd przez pdf.js; eksport/przenoszenie przez PDF z zaszytymi
danymi, ZIP, paczkę `.suresync`.

## Zakres i zakazy (zmienne)

W zakresie, w tej kolejności ważności:
1. **Silnik zdjęć** — `PhotoAnnotator.jsx`, `MediaUploader.jsx`, `imageCompressor.js`, `imageScale.js`,
   `imageStore.js`, osadzanie zdjęć w `pdf/core.js`. Sprawdź m.in.: orientację EXIF i HEIC z iPhone'a, mapowanie
   współrzędnych wskaźnika przy zoomie/devicePixelRatio/zmianie orientacji ekranu, limity pamięci canvas w iOS Safari
   (rozmiar płótna, liczba płócien, zwalnianie), wycieki `URL.createObjectURL`, podwójną kompresję JPEG i utratę
   jakości przy kolejnych edycjach, czy oryginał jest zachowany i czy edycję da się cofnąć, undo/redo, utratę
   niezapisanych adnotacji, obsługę gestów (pinch, przewijanie strony vs rysowanie, rysik, dłoń), czytelność
   adnotacji w PDF (grubość, kolor, skala), wydajność przy wielu zdjęciach, brakujące narzędzia, które realnie
   przydają się w raporcie serwisowym (np. strzałka, tekst, kadrowanie, obrót, numerowane znaczniki, rozmycie).
2. **Łatwość obsługi (UX)** całej aplikacji wyczytana z kodu: ścieżka od „nowy raport” do PDF/wysyłki (liczba
   kroków, martwe końce), komunikaty i puste stany, walidacja i jej czytelność, ryzyko utraty danych z punktu
   widzenia użytkownika, ergonomia telefonu (cele dotykowe < 44 px, klawiatura iOS zasłaniająca pola, safe-area,
   strefa kciuka), dostępność (role/aria, focus w modalach, kontrast w trybie ciemnym), spójność słownictwa.
3. **Błędy w kodzie UI** — stan i efekty Reacta (wyścigi, nieaktualne domknięcia, brak sprzątania), obsługa błędów.

Poza zakresem (decyzje właściciela — nie proponuj):
- backend, logowanie, integracja z SharePointem, pulpit „Analiza” (D3);
- pamięć podglądu PDF i duże wideo w ZIP/backupie (D8);
- przywracanie usuniętych modułów: testy prototypu, ticket z montażu, reklamacja (D13);
- React 19, Tailwind 4, `@vitejs/plugin-react` 6, zmiany CI (D19);
- znane ograniczenia: Teams na iOS, podgląd PDF / XLSX offline, voice-to-text przez serwer przeglądarki,
  wolny tekst zamiast słowników.

Zasady obowiązujące w repo (naruszenie = znalezisko): data dnia tylko przez `todayLocal()`/`localDateOf()`
z `src/utils/time.js`; pliki mediów kasuje tylko `saveReport` po udanym zapisie (`queueMediaDelete`), nigdy komponent
od razu; pdf.js tylko przez `src/utils/pdfjs.js` (build legacy).

Testy E2E (Playwright, 61 przypadków, szczęśliwe ścieżki) i `APLIKACJA.md` nie są w wyciągu — jeśli werdykt od nich
zależy, wpisz w `BRAKUJE`.

## Kryterium akceptacji (zmienne)

Każde znalezisko ma `plik:linia` z wyciągu i konkretny scenariusz; propozycje mają punkt zaczepienia w kodzie
i koszt. Nie wypełniaj listy na siłę — lepiej 12 trafnych niż 40 ogólnych. Uwagi typu „dodaj testy” albo
„rozbij plik” tylko, gdy wskażesz konkretny błąd, któremu to zapobiega.

## Co przeczytać

(zastąpione wyciągiem)

# Decyzje wykonane lub zastąpione (przeniesione z NEXT.md)

Najnowsze na górze. Obowiązujące decyzje są w tabeli w `NEXT.md`.

| # | decyzja | uzasadnienie (1 linia) | wykonana |
|---|---|---|---|
| D14 | pdf.js zostaje na 3.x z `isEvalSupported: false`; podniesienie do 4.x/5.x tylko jako osobna partia | 4.x/5.x zmienia plik workera (`.mjs`) i wymagania przeglądarki telefonów; obejście zamyka CVE | wykonana: pdf.js 6 (build `legacy`), v1.28, 2026-12-16 |
| D12 | Wysyłka ticketów bez serwera; stały adres konstrukcji w Ustawieniach zamrożony — adresata wybiera monter; przycisk „Wyślij do konstruktora” | człowiek 2026-12-14: „ten adres konstrukcji w ustawieniach narazie zamrażamy” | moduł ticketu usunięty (D13), v1.24, 2026-12-16 |
| D10 | Ticket z montażu = lista punktów; wymagany tylko nr projektu + 1 punkt; w rejestrze XLSX wiersz = punkt | człowiek 2026-12-14: „Punkt = osobny wiersz” | wykonana w v1.21; moduł usunięty (D13), v1.24, 2026-12-16 |
| D11 | Wysyłka ticketów bez serwera (D3 nadal), jeden odbiorca: adres skrzynki / kanału Teams w Ustawieniach, nie w kodzie (repo publiczne) | człowiek 2026-12-14: „Bez serwera, teraz”, „Jeden adres / kanał” | zastąpiona przez D12 (adres zamrożony), v1.23, 2026-12-14 |
| D6 | Kolejność: W8+W9 → L7/A4 → W7 (osobno, większe) | człowiek 2026-12-01: „W8+W9 (Recommended)” | v1.15–v1.17, 2026-12-01 |
| D7 | L7/A4: „Wyślij mailem” widoczny zawsze; z udostępnianiem → PDF jako załącznik, bez → mailto + pobranie + potwierdzenie | człowiek 2026-12-01: „Pokaż wszędzie” | v1.16, 2026-12-01 |

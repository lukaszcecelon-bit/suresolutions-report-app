# Decyzje wykonane lub zastąpione (przeniesione z NEXT.md)

Najnowsze na górze. Obowiązujące decyzje są w tabeli w `NEXT.md`.

| # | decyzja | uzasadnienie (1 linia) | wykonana |
|---|---|---|---|
| D27 | Zakres po D25 = cała reszta audytu, kolejność błędy → drobne → średnie: v1.36 C2, audyt-D6, -D7, -D8; v1.37 C5, reszta E6, P7; v1.38 C4; v1.39 audyt-D9 + P6; potem P14, P13, P2 — każda osobno | człowiek 2026-12-16: zaznaczył wszystkie 4 grupy; podział na partie i kolejność — domyślne wykonawcy | wykonana: v1.36–v1.42 (ostatnia P2 w v1.42), 2026-12-18 |
| D25 | Zakres po D20: A12, A13, A14, A18, C1, C3, D3, D4 (v1.32), potem A15, A16, A17, D5 (osobne partie); C2, C4, C5, D6–D9 i propozycje P — później | człowiek 2026-12-16: „8 małych + 4 średnie” | wykonana: v1.32–v1.35; reszta → D27, 2026-12-16 |
| D26 | D3: zmiana daty w nagłówku uruchomienia przesuwa sesję i zatrzymania o tyle samo dni (godziny zostają), bez pytania | człowiek 2026-12-16: „Przesuń o tyle dni” | wykonana: v1.32 (D3), 2026-12-16 |
| D24 | DYSPOZYCJA (zakres: sesja wdrożenia D20): wszystkie poprawki D20 w jednej sesji bez progu kontekstu; commit po każdym pakiecie; Opus high | człowiek 2026-12-16: „w nowej sesji niezależnie od wielkości kontekstu masz wykonać wszystkie zadania […] Wszystko lecimy na Opus High” | wykonana: v1.30 + v1.31 w jednej sesji, 2026-12-16 |
| D22 | Powód zatrzymania: pusty na starcie i wymagany — „Zapisz i wznów” nie przejdzie bez wyboru | człowiek 2026-12-16: „3. A” | wykonana: v1.30 (audyt-D2), 2026-12-16 |
| D21 | SAT/FAT: nowy test i wynik odbioru startują jako „nie oceniono”; nieocenione = ostrzeżenie „mimo to” (NIE brak krytyczny), w PDF „nie oceniono”; stare raporty bez zmian | człowiek 2026-12-16: „2. Ostrzeżenie” | wykonana: v1.30 (audyt-D1), 2026-12-16 |
| D20 | Zakres wdrożenia z audytu: pakiet A (A1–A11), pakiet B (B1–B6), audyt-D1, audyt-D2; pakiet C i reszta D później | człowiek 2026-12-16: „1. Opcja B” | wykonana: v1.30 (A, audyt-D1/D2) + v1.31 (B), 2026-12-16 |
| D14 | pdf.js zostaje na 3.x z `isEvalSupported: false`; podniesienie do 4.x/5.x tylko jako osobna partia | 4.x/5.x zmienia plik workera (`.mjs`) i wymagania przeglądarki telefonów; obejście zamyka CVE | wykonana: pdf.js 6 (build `legacy`), v1.28, 2026-12-16 |
| D12 | Wysyłka ticketów bez serwera; stały adres konstrukcji w Ustawieniach zamrożony — adresata wybiera monter; przycisk „Wyślij do konstruktora” | człowiek 2026-12-14: „ten adres konstrukcji w ustawieniach narazie zamrażamy” | moduł ticketu usunięty (D13), v1.24, 2026-12-16 |
| D10 | Ticket z montażu = lista punktów; wymagany tylko nr projektu + 1 punkt; w rejestrze XLSX wiersz = punkt | człowiek 2026-12-14: „Punkt = osobny wiersz” | wykonana w v1.21; moduł usunięty (D13), v1.24, 2026-12-16 |
| D11 | Wysyłka ticketów bez serwera (D3 nadal), jeden odbiorca: adres skrzynki / kanału Teams w Ustawieniach, nie w kodzie (repo publiczne) | człowiek 2026-12-14: „Bez serwera, teraz”, „Jeden adres / kanał” | zastąpiona przez D12 (adres zamrożony), v1.23, 2026-12-14 |
| D6 | Kolejność: W8+W9 → L7/A4 → W7 (osobno, większe) | człowiek 2026-12-01: „W8+W9 (Recommended)” | v1.15–v1.17, 2026-12-01 |
| D7 | L7/A4: „Wyślij mailem” widoczny zawsze; z udostępnianiem → PDF jako załącznik, bez → mailto + pobranie + potwierdzenie | człowiek 2026-12-01: „Pokaż wszędzie” | v1.16, 2026-12-01 |

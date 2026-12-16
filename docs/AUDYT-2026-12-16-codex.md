```yaml
STATUS: GOTOWE

ZNALEZISKA:
  - id: Z1
    obszar: kod
    gdzie: src/components/reports/CommissioningReport.jsx:319-332, src/utils/storage.js:189-224
    co: Usunięcie zatrzymania kasuje jego media przed zapisem raportu — zastąpić bezpośrednie kasowanie przez queueMediaDelete.
    dowod: deleteImage, deleteOriginal i deleteVideo są wywoływane przed setReport, z pominięciem kolejki, sprawdzenia współdzielonych plików i editBaseId.
    scenariusz: Usuń zatrzymanie ze zdjęciami przy pełnym localStorage → zapis raportu zawodzi → po ponownym otwarciu zatrzymanie istnieje, zdjęcia już nie.
    waga: krytyczne
    czego_nie_dowodzi: Nie dowodzi utraty plików przy każdym skutecznym usunięciu zatrzymania.

  - id: Z2
    obszar: zdjecia
    gdzie: src/components/common/MediaUploader.jsx:117-150, src/utils/imageStore.js:106-115, src/utils/imageStore.js:148-160
    co: Zapis adnotacji może pozostawić trzy różne wersje zdjęcia i zamknąć edytor po błędzie — zapisywać nową wersję pod nowymi ID i przełączać referencje dopiero po sukcesie.
    dowod: Podmiana czystej bazy, podmiana obrazu wynikowego i podmiana miniatury są osobnymi operacjami, po których dopiero następuje updateItem, a finally zawsze zamyka edytor.
    scenariusz: Ponownie edytuj zdjęcie, przytnij je, zapisz → podmiana editBaseId succeeds, zapis originalId zawodzi → następne otwarcie łączy nowy kadr ze starymi współrzędnymi.
    waga: krytyczne
    czego_nie_dowodzi: Obsługa nieudanego kodowania canvas w samym PhotoAnnotator działa osobno.

  - id: Z3
    obszar: zdjecia
    gdzie: src/utils/syncPackage.js:488-517, src/components/common/MediaUploader.jsx:124-145, src/utils/pdf/core.js:143-160, src/utils/pdf/core.js:979-985
    co: Import nowszej edycji przez „Nadpisz” może pozostawić stare zdjęcie w PDF i ZIP — rozróżniać wersję źródła od wersji z adnotacjami.
    dowod: Import lite podmienia miniaturę, ale pomija każdy istniejący lokalnie originalId oraz editBaseId, tymczasem PDF i ZIP korzystają z originalId.
    scenariusz: Wyślij raport z telefonu na komputer, dodaj strzałkę na komputerze, odeślij PDF-ED i wybierz Nadpisz na telefonie → miniatura pokazuje strzałkę, kolejny PDF może zawierać zdjęcie sprzed edycji.
    waga: krytyczne
    czego_nie_dowodzi: Problem nie wymaga błędu dekodowania ani utraty pliku podczas transportu.

  - id: Z4
    obszar: zdjecia
    gdzie: src/utils/storage.js:145-149, src/utils/syncPackage.js:78-108, src/utils/syncPackage.js:158-186, src/components/common/PhotoAnnotator.jsx:126-133, src/components/common/PhotoAnnotator.jsx:196-222
    co: Przenoszenie raportu pomniejsza czystą bazę bez przeliczenia wektorów — zapisywać wymiary układu współrzędnych i skalować adnotacje do rzeczywistej bazy.
    dowod: editBaseId wchodzi do originals podlegających zmniejszeniu, report.json zachowuje stare shapes, a edytor przelicza je tylko przy własnym zmniejszaniu obrazu ponad 16 MP.
    scenariusz: Zdjęcie 4000 × 3000 px, początek strzałki w punkcie (3000, 1500), przeniesiona baza 1200 × 900 px → po otwarciu na drugim urządzeniu punkt nadal ma (3000, 1500) zamiast (900, 450).
    waga: krytyczne
    czego_nie_dowodzi: Pierwszy PDF może wyglądać poprawnie, ponieważ korzysta ze spłaszczonego obrazu.

  - id: Z5
    obszar: zdjecia
    gdzie: src/components/common/PhotoAnnotator.jsx:750-775
    co: Kadrowanie usuwa adnotacje znajdujące się wewnątrz wybranego kadru — wykonać map(shift) przed filter(inside).
    dowod: inside porównuje stare współrzędne z szerokością i wysokością nowego obrazu, a przesunięcie o cx i cy następuje później.
    scenariusz: Obraz 1000 × 800 px, kadr x=600, y=100, w=300, h=400, strzałka od (690,200) do (800,300) → strzałka znika, bo 690 < 300 jest fałszem.
    waga: krytyczne
    czego_nie_dowodzi: Samo kopiowanie pikseli kadru może być prawidłowe.

  - id: Z6
    obszar: zdjecia
    gdzie: src/components/common/PhotoAnnotator.jsx:196-218, src/components/common/PhotoAnnotator.jsx:750-803, src/components/common/PhotoAnnotator.jsx:886-912, src/components/common/MediaUploader.jsx:124-145
    co: Pierwsza edycja dużego zdjęcia oraz zapis kadru trwale zastępują pierwotny materiał — zachować niezmienny plik źródłowy i osobną wersję roboczą.
    dowod: Automatyczne skalowanie, obrót i kadr ustawiają baseDirtyRef, następnie zapisywana jest przekształcona baza, a originalId otrzymuje spłaszczony wynik.
    scenariusz: Wczytaj zdjęcie 48 MP, dodaj jedną strzałkę i zapisz → w pokazanym modelu danych pozostają wersje do 16 MP, bez możliwości odzyskania pierwotnej rozdzielczości z raportu.
    waga: krytyczne
    czego_nie_dowodzi: Nie oznacza usunięcia zdjęcia z systemowej galerii telefonu.

  - id: Z7
    obszar: zdjecia
    gdzie: src/components/reports/CommissioningReport.jsx:150-190, src/components/reports/CommissioningReport.jsx:535-546, src/components/common/MediaUploader.jsx:218-282
    co: Wznowienie maszyny podczas dodawania zdjęć może zgubić dokumentację albo przypisać ją do innego zatrzymania — powiązać operację z trwałym ID zatrzymania.
    dowod: MediaUploader przekazuje wynik po zakończeniu pętli, zapis zatrzymania pobiera aktualne media i zeruje activeStop, a spóźniony patchActiveStop aktualizuje bieżący obiekt bez kontroli jego tożsamości.
    scenariusz: Wybierz kilka zdjęć zatrzymania A, od razu wznów maszynę i rozpocznij zatrzymanie B → opóźniony wynik importu A może trafić do B.
    waga: krytyczne
    czego_nie_dowodzi: Częstotliwość wystąpienia zależy od czasu przetwarzania plików.

  - id: Z8
    obszar: kod
    gdzie: src/components/common/NotesList.jsx:27-34, src/components/common/NotesList.jsx:51-63, src/components/common/MediaUploader.jsx:175-181, src/components/common/MediaUploader.jsx:274-277, src/components/reports/ServiceReport.jsx:317-321
    co: Opóźnione dodanie zdjęcia do obserwacji może cofnąć późniejsze zmiany tekstu w całej sekcji — aktualizować pojedynczy rekord na najnowszym stanie rodzica.
    dowod: NotesList.update buduje całą tablicę z list przechwyconej podczas renderowania, a rodzic podstawia otrzymaną tablicę pod observations.
    scenariusz: Rozpocznij import zdjęć do obserwacji A, podczas przetwarzania dopisz tekst w B → zakończenie importu może przywrócić starszą treść B.
    waga: krytyczne
    czego_nie_dowodzi: Funkcyjny setReport w rodzicu nie zabezpiecza przed podstawieniem już nieaktualnej tablicy.

  - id: Z9
    obszar: kod
    gdzie: src/components/common/ReportActionBar.jsx:28-31, src/components/common/ReportTopBar.jsx:18-19, src/utils/useAutoSave.js:109-130, src/utils/useAutoSave.js:182-194
    co: „Zapisz i wyjdź” pozwala utracić niezapisaną wersję przy konflikcie kart — uzależnić nawigację od wyniku jawnego zapisu.
    dowod: Przycisk wykonuje navigate, a zapis przy odmontowaniu może zwrócić conflict i ustawić stan komponentu, który właśnie znika.
    scenariusz: Edytuj ten sam raport w dwóch oknach, doprowadź do konfliktu i naciśnij Zapisz i wyjdź bez wyboru wersji → lokalna edycja nie trafia do saveReport.
    waga: krytyczne
    czego_nie_dowodzi: Zwykłe wyjście bez konfliktu ma mechanizm zapisu przy odmontowaniu.

  - id: Z10
    obszar: kod
    gdzie: src/utils/storage.js:372-395, src/pages/Reports.jsx:193-200
    co: Usuwanie całego raportu zleca kasowanie mediów przed potwierdzeniem usunięcia wpisu — najpierw skutecznie usunąć rekord i obsłużyć błąd.
    dowod: deleteImages, deleteOriginals i deleteVideos są wywoływane przed localStorage.removeItem, którego wyjątek jest ignorowany, następnie UI zgłasza sukces.
    scenariusz: Usuń raport przy działającym IndexedDB i niedostępnym zapisie localStorage → po ponownym odczycie może wrócić raport pozbawiony plików.
    waga: krytyczne
    czego_nie_dowodzi: Kod sprawdza współdzielenie mediów między raportami.

  - id: Z11
    obszar: kod
    gdzie: src/utils/syncPackage.js:488-529, src/utils/storage.js:232-263
    co: Nieudany import z nadpisaniem może wcześniej zmienić zdjęcia istniejącego raportu — przygotować media pod nowymi ID przed zapisem raportu.
    dowod: Istniejące pliki są podmieniane przed saveReport, a ścieżka błędu zatrzymuje dalszy import bez przywrócenia podmienionych danych.
    scenariusz: Importuj pełną kopię przy ograniczonym miejscu, wybierz Nadpisz → zdjęcia zapisują się w IndexedDB, zapis JSON zawodzi → po przeładowaniu stary raport może korzystać z nowych zdjęć.
    waga: krytyczne
    czego_nie_dowodzi: Blokada withMediaWriteLock chroni przed równoległym sprzątaniem, lecz nie zapewnia wycofania operacji.

  - id: Z12
    obszar: zdjecia
    gdzie: src/utils/syncPackage.js:111-136, src/utils/syncPackage.js:194-225, src/utils/syncPackage.js:684-690, src/components/common/StorageAlerts.jsx:29-36
    co: Backup może zostać oznaczony jako udany mimo brakujących zdjęć — porównać liczbę i identyfikatory faktycznie zapisanych plików z referencjami raportów.
    dowod: Manifest liczy referencje, pakowanie iteruje po dostępnych plikach, a backupAllReports po eksporcie stempluje datę kopii bez kontroli kompletności.
    scenariusz: Raport wskazuje dziesięć zdjęć, jedno jest niedostępne w IndexedDB → backup może zawierać dziewięć plików, a baner zalecić usuwanie starych raportów.
    waga: krytyczne
    czego_nie_dowodzi: Nie określa przyczyny wcześniejszego zagubienia pliku.

  - id: Z13
    obszar: kod
    gdzie: src/utils/useAutoSave.js:118-125, src/utils/useReportPage.js:86-92, src/utils/syncPackage.js:164-184, src/components/common/PackageImportDialog.jsx:68-77
    co: PDF-ED może przenosić aktualną treść ze starym updatedAt — eksportować ostatnią skutecznie zapisaną wersję raportu.
    dowod: Autosave aktualizuje baseRef i savedAt, lecz nie aktualizuje updatedAt obiektu report przekazywanego do eksportu, a import domyślnie pomija równe znaczniki.
    scenariusz: Na dwóch urządzeniach istnieje ten sam raport T0, na pierwszym dopisz obserwację, zaczekaj na Zapisano i wyślij bez ponownego otwierania → drugie urządzenie może zaproponować Pomiń jako tę samą wersję.
    waga: istotne
    czego_nie_dowodzi: Użytkownik nadal może ręcznie wybrać nadpisanie.

  - id: Z14
    obszar: zdjecia
    gdzie: src/components/common/PhotoAnnotator.jsx:814-833, src/components/common/PhotoAnnotator.jsx:866-875, src/components/common/PhotoAnnotator.jsx:924-929, src/components/common/PhotoAnnotator.jsx:976-989, src/components/common/PhotoAnnotator.jsx:998
    co: Główne „Zapisz” pomija wpisywany tekst i niezastosowany kadr — zatwierdzać bieżącą operację albo wyłączać główny zapis do jej zakończenia.
    dowod: save korzysta z shapes i baseRef, natomiast tekst do chwili commitText pozostaje w textEditor, a kadr do applyCrop w cropRect.
    scenariusz: Wpisz „Wyciek oleju” i naciśnij górne Zapisz zamiast Gotowe → zapisany obraz nie zawiera nowego tekstu.
    waga: istotne
    czego_nie_dowodzi: Tekst zatwierdzony przyciskiem Gotowe podlega zwykłemu zapisowi.

  - id: Z15
    obszar: zdjecia
    gdzie: src/components/common/PhotoAnnotator.jsx:866-914, src/components/common/PhotoAnnotator.jsx:924-929, src/components/common/PhotoAnnotator.jsx:1041-1044
    co: Podczas asynchronicznego zapisu można nadal zmieniać bazę i wielokrotnie uruchamiać zapis — blokować edycję i powtórne zatwierdzenie do zakończenia operacji.
    dowod: Spłaszczony obraz powstaje przed asynchronicznym toBlob, a makeBase odczytuje później bieżące baseRef.current i baseDirtyRef.current.
    scenariusz: Na dużym zdjęciu naciśnij Zapisz i przed zakończeniem kodowania Obróć → spłaszczony obraz oraz czysta baza mogą pochodzić z różnych stanów edytora.
    waga: istotne
    czego_nie_dowodzi: Nie znam długości dostępnego okna czasowego na konkretnym iPhonie.

  - id: Z16
    obszar: zdjecia
    gdzie: src/components/common/MediaUploader.jsx:61-110, src/components/common/MediaUploader.jsx:401-413, src/components/common/PhotoAnnotator.jsx:126-133, src/components/common/PhotoAnnotator.jsx:196-227
    co: Równoległe otwieranie zdjęć może pomieszać obraz z adnotacjami i pozostawić niezwrócony object URL — oznaczać żądania kolejnym numerem i montować edytor z kluczem zdjęcia.
    dowod: openAnnotator nie anuluje wcześniejszego odczytu, openBlob nadpisuje jedyny ref URL, a reducer inicjalizuje kształty tylko przy montowaniu.
    scenariusz: Szybko dotknij edycji zdjęcia A i B przed zakończeniem odczytu → drugi wynik może zmienić source już otwartego edytora bez ponownej inicjalizacji historii.
    waga: istotne
    czego_nie_dowodzi: Normalne zamknięcie pojedynczego edytora zwalnia jego URL.

  - id: Z17
    obszar: zdjecia
    gdzie: src/components/common/MediaUploader.jsx:82-103, src/components/common/MediaUploader.jsx:124-145, src/utils/imageStore.js:148-159, src/utils/pdf/core.js:979-1001
    co: Edycja awaryjnie otwartej miniatury może awansować ją do roli pełnego oryginału — jawnie oznaczać obniżoną jakość i wymagać świadomego wyboru.
    dowod: Gdy originalId istnieje w raporcie, ale pliku brakuje, edytor korzysta z miniatury, a replaceOriginal zapisuje wynik pod tym samym ID.
    scenariusz: Otwórz zdjęcie z dostępną miniaturą 400 × 300 px i brakującym oryginałem, dodaj adnotację i wygeneruj ZIP → pomniejszony obraz zostanie potraktowany jak dostępny oryginał.
    waga: istotne
    czego_nie_dowodzi: Nie oznacza, że w typowym raporcie edycja odbywa się na miniaturze.

  - id: Z18
    obszar: zdjecia
    gdzie: src/utils/pdf/core.js:132-154, src/utils/imageStore.js:148-159, src/utils/imageStore.js:169-177, src/utils/syncPackage.js:86-96
    co: Spóźnione generowanie cache może przywrócić nieaktualne zdjęcie po zapisaniu adnotacji — kluczować cache wersją obrazu lub sprawdzać wersję przed zapisem.
    dowod: replaceOriginal unieważnia medium w transakcji, lecz trwający wcześniej downsample może później bezwarunkowo wykonać putMedium pod tym samym ID.
    scenariusz: W oknie A rozpocznij generowanie PDF, w oknie B zapisz zmianę zdjęcia przed zakończeniem skalowania w A → następny PDF może pobrać stary obraz z odtworzonego cache.
    waga: istotne
    czego_nie_dowodzi: Przy operacjach wykonywanych kolejno mechanizm unieważniania cache jest obecny.

  - id: Z19
    obszar: zdjecia
    gdzie: src/components/common/MediaUploader.jsx:23-27, src/components/common/MediaUploader.jsx:228-252, src/utils/imageCompressor.js:8-14
    co: Rozpoznawanie zdjęć po rozszerzeniu jest nieskuteczne przy pustym MIME — przekazywać do kompresora Blob z ustalonym typem i centralizować sprzątanie.
    dowod: mediaKindOf akceptuje nazwę pliku, kompresor odrzuca ten sam plik przez !blob.type, a catch bezpośrednio wywołuje deleteOriginal i deleteImage w komponencie.
    scenariusz: Wybierz poprawny plik pomiar.jpg z type równym pustemu stringowi → oryginał zostaje zapisany, kompresor odrzuca zdjęcie, komponent zleca jego skasowanie.
    waga: istotne
    czego_nie_dowodzi: Samo rozszerzenie HEIC nie gwarantuje możliwości zdekodowania obrazu.

  - id: Z20
    obszar: zdjecia
    gdzie: src/components/common/PhotoAnnotator.jsx:196-227, src/components/common/PhotoAnnotator.jsx:461-476, src/components/common/PhotoAnnotator.jsx:755-758, src/components/common/PhotoAnnotator.jsx:782-789, src/components/common/PhotoAnnotator.jsx:924-929
    co: Edytor nie ma bezpiecznego stanu błędu wczytania i tworzenia kontekstu canvas — obsłużyć onerror, brak kontekstu oraz blokować operacje przed ready.
    dowod: Image ma tylko onload, nieudane utworzenie kontekstu zmniejszającego pozostawia pierwotne wymiary, a rysowanie, obrót i kadr używają kontekstu bez sprawdzenia.
    scenariusz: Otwórz raport na urządzeniu, które nie dekoduje zapisanego formatu, albo doprowadź do odmowy utworzenia kontekstu → pozostają aktywne przyciski edycji bez prawidłowej bazy.
    waga: istotne
    czego_nie_dowodzi: DO_ROZSTRZYGNIECIA pozostaje zachowanie konkretnych wersji Safari dla HEIC.

  - id: Z21
    obszar: wydajnosc
    gdzie: src/components/common/PhotoAnnotator.jsx:202-218, src/components/common/PhotoAnnotator.jsx:234-241, src/components/common/PhotoAnnotator.jsx:750-789, src/components/common/PhotoAnnotator.jsx:886-912, src/utils/imageScale.js:17-23
    co: Edytor ogranicza powierzchnię pojedynczej bazy, ale nie kontroluje łącznego kosztu płócien — zwalniać nieużywane bufory i ograniczyć liczbę pełnowymiarowych kopii.
    dowod: Powstają osobne płótna bazy, widoku, przekształceń, wyniku i czystej bazy, bez odpowiednika release z imageScale. Przy założeniu 4 B na piksel jedno płótno 16 MP odpowiada 64 MB surowych pikseli.
    scenariusz: Na iPhonie otwieraj kolejno duże zdjęcia, obracaj je i zapisuj → rośnie ryzyko odmowy alokacji podczas kolejnej edycji.
    waga: istotne
    czego_nie_dowodzi: DO_ROZSTRZYGNIECIA pozostaje rzeczywisty szczyt pamięci, moment zwolnienia buforów i liczba zdjęć prowadząca do awarii.

  - id: Z22
    obszar: zdjecia
    gdzie: src/components/common/PhotoAnnotator.jsx:60-65, src/components/common/PhotoAnnotator.jsx:566-588, src/components/common/PhotoAnnotator.jsx:648-655, src/components/common/PhotoAnnotator.jsx:667-695, src/components/common/PhotoAnnotator.jsx:936-939
    co: Rozpoczęcie pinch podczas przesuwania oznaczenia pozostawia niezatwierdzoną zmianę bez kroku Cofnij — wycofywać LIVE do origin przy przejściu w gest.
    dowod: beginGesture zeruje dragRef bez przywrócenia origin, a COMMIT_FROM wymaga istniejącego dragRef. Dodatkowo pointercancel korzysta z tej samej funkcji co pointerup.
    scenariusz: Przesuń istniejącą strzałkę jednym palcem, dołóż drugi palec i powiększ → strzałka zostaje przesunięta, lecz Cofnij może cofnąć poprzednią operację.
    waga: istotne
    czego_nie_dowodzi: Zwykłe przeciąganie zakończone pointerup zapisuje krok historii.

  - id: Z23
    obszar: zdjecia
    gdzie: src/components/common/PhotoAnnotator.jsx:183-188, src/components/common/PhotoAnnotator.jsx:435-455, src/components/common/PhotoAnnotator.jsx:475-480, src/components/common/PhotoAnnotator.jsx:648-659, src/components/common/PhotoAnnotator.jsx:900-905
    co: Przesunięte oznaczenia mogą być widoczne poza zdjęciem i zniknąć w eksporcie — ograniczyć położenie całego kształtu oraz przycinać podgląd do obrazu.
    dowod: clampToImage służy tworzeniu nowych oznaczeń, natomiast moveShape i resizeShape przyjmują nieograniczone współrzędne, a widok rysuje bez klipu zdjęcia.
    scenariusz: Otwórz zdjęcie pionowe z bocznymi marginesami, przesuń napis na ciemny margines i zapisz → napis widoczny w edytorze nie zmieści się w obrazie wynikowym.
    waga: istotne
    czego_nie_dowodzi: Nie wskazuje błędu samego przeliczenia współrzędnych wskaźnika.

  - id: Z24
    obszar: zdjecia
    gdzie: src/components/common/PhotoAnnotator.jsx:249-268, src/components/common/PhotoAnnotator.jsx:172-180, src/components/common/PhotoAnnotator.jsx:538-545
    co: Zmiana rozmiaru widoku może skasować powiększenie albo pozostawić skalę poza zakresem — inicjalizować poprzednią skalę dopasowania przy załadowaniu zdjęcia.
    dowod: Pierwsze dopasowanie nie ustawia prevFitRef, pierwszy późniejszy resize uznaje null za dopasowanie, a druga gałąź clampView ogranicza wyłącznie przesunięcie.
    scenariusz: Po wczytaniu zdjęcia powiększ detal i zmień rozmiar okna przy prevFitRef równym null → zamiast zachować detal edytor dopasuje całe zdjęcie.
    waga: istotne
    czego_nie_dowodzi: DO_ROZSTRZYGNIECIA pozostaje kolejność zdarzeń ResizeObserver na poszczególnych urządzeniach.

  - id: Z25
    obszar: zdjecia
    gdzie: src/components/common/PhotoAnnotator.jsx:278-291, src/components/common/PhotoAnnotator.jsx:319-330, src/components/common/PhotoAnnotator.jsx:451-455, src/components/common/PhotoAnnotator.jsx:902-905
    co: Wielkość tekstu zależy od urządzenia, a uchwyt wielowierszowego napisu błędnie zwiększa font — przechowywać rozmiar w obrazie i uwzględniać liczbę wierszy.
    dowod: Minimum fontu wynosi 16/fitScale także podczas eksportu. Dla w=24 i fitScale=0,25 font ma 72 px, a przy fitScale=0,08 ma 200 px. Uchwyt dzieli wysokość wyłącznie przez 1,25.
    scenariusz: Otwórz na telefonie napis utworzony na dużym ekranie albo nieznacznie przesuń uchwyt dwuwierszowego tekstu → napis może znacznie urosnąć i zasłonić detal.
    waga: istotne
    czego_nie_dowodzi: Zmiana samego zoomu bez zmiany fitScale nie powoduje tego przeliczenia.

  - id: Z26
    obszar: zdjecia
    gdzie: src/components/common/PhotoAnnotator.jsx:402-417, src/components/common/PhotoAnnotator.jsx:596-616
    co: Wnętrze prostokąta i elipsy przechwytuje próbę rysowania kolejnego oznaczenia — ograniczyć trafienie do obrysu lub wprowadzić osobny tryb zaznaczania.
    dowod: hitShape zwraca prawdę dla całego wnętrza figury, a sprawdzanie istniejących kształtów poprzedza uruchomienie narzędzia tekstowego i rysowania.
    scenariusz: Obrysuj prostokątem szafę sterowniczą, wybierz Tekst i dotknij środka prostokąta → zaznaczysz prostokąt zamiast rozpocząć wpisywanie.
    waga: istotne
    czego_nie_dowodzi: Umieszczanie oznaczeń poza istniejącymi figurami pozostaje dostępne.

  - id: Z27
    obszar: pdf
    gdzie: src/utils/pdf/core.js:163-178, src/utils/pdf/core.js:663-665, src/utils/pdf/core.js:740-741, src/utils/pdf/core.js:788-790, src/utils/pdf/core.js:904-908
    co: PDF może zawierać pustą ramkę zdjęcia przy liczniku braków równym zero — rejestrować nieudane addImage i raportować je użytkownikowi.
    dowod: countMissingPhotos sprawdza wyłącznie obecność dataUrl, błędy dekodowania wymiarów są ignorowane, podobnie wyjątki addImage we wszystkich trzech miejscach osadzania.
    scenariusz: W cache znajduje się uszkodzony, niepusty dataURL → addImage zgłasza wyjątek → dokument powstaje z ramką, bez zdjęcia i bez ostrzeżenia o jego braku.
    waga: istotne
    czego_nie_dowodzi: Nie określa częstości występowania uszkodzonych danych w produkcji.

  - id: Z28
    obszar: pdf
    gdzie: src/pages/Reports.jsx:212-228, src/utils/pdf/core.js:918-921, src/utils/useReportPage.js:123-141, src/components/common/LoadingOverlay.jsx:26, src/components/common/Toast.jsx:88-93
    co: Szybki PDF z listy pomija ostrzeżenie o brakujących zdjęciach, a w formularzu ostrzeżenie może być przykryte — wspólnie potwierdzać niekompletny eksport przed wysyłką.
    dowod: Reports pobiera tylko blob i filename. Formularz wywołuje warnMissing podczas downloading, gdy overlay ma z-index 120, a toast 100.
    scenariusz: Otwórz Raporty na drugim urządzeniu bez części zdjęć i wybierz PDF → po wygenerowaniu możesz otrzymać wyłącznie komunikat o udostępnieniu lub pobraniu.
    waga: istotne
    czego_nie_dowodzi: Załącznik fotograficzny PDF ma osobny tekst zastępczy dla brakującego dataUrl.

  - id: Z29
    obszar: kod
    gdzie: src/components/reports/CommissioningReport.jsx:83-104, src/components/reports/CommissioningReport.jsx:122-125, src/components/reports/CommissioningReport.jsx:242-264, src/components/reports/CommissioningReport.jsx:584-587, src/components/reports/CommissioningReport.jsx:629
    co: Dwa pola tej samej daty uruchomienia zmieniają różne dane — skierować obie edycje przez wspólną funkcję przenoszącą sesję.
    dowod: setSessionDate przenosi sesję i zatrzymania, updateHeader zmienia nagłówek, a efekt naprawczy dotyczy tylko sesji ręcznych i nie przenosi zatrzymań.
    scenariusz: Po zakończeniu sesji na żywo zmień datę w Nagłówku raportu → data i numer raportu zostaną zmienione, znaczniki sesji oraz zatrzymań pozostaną na wcześniejszym dniu.
    waga: istotne
    czego_nie_dowodzi: Zmiana przez dedykowane pole daty sesji korzysta z innej ścieżki.

  - id: Z30
    obszar: kod
    gdzie: src/utils/commissioningTime.js:7-10, src/utils/commissioningTime.js:24-28, src/utils/commissioningTime.js:48-50, src/components/reports/CommissioningReport.jsx:247-260
    co: Korekta daty sesji na żywo usuwa sekundy pomiaru — przenosić znaczniki z zachowaniem sekund i milisekund.
    dowod: moveKeepingOffset pobiera wyłącznie HH:MM, a isoOnDate ustawia sekundy i milisekundy na zero.
    scenariusz: Sesja od 08:00:10 do 08:00:50 trwa 40 s → po zmianie daty oba znaczniki wskazują 08:00:00 i czas sesji wynosi zero.
    waga: istotne
    czego_nie_dowodzi: Ręcznie wprowadzane godziny mają od początku dokładność minutową.

  - id: Z31
    obszar: ux
    gdzie: src/components/reports/SatFatReport.jsx:95-103, src/components/reports/SatFatReport.jsx:132-139, src/utils/validateReport.js:68-72, src/utils/pdf/satfat.js:122-145, src/utils/pdf/satfat.js:150-152
    co: Pusty test odbiorowy może uchodzić za zaliczony, a odbiór za zaakceptowany — wymagać świadomego wyniku i sprawdzać treść testów.
    dowod: Nowy test otrzymuje status pass, raport finalStatus accepted, a walidator sprawdza tylko niepustość tablicy tests.
    scenariusz: Uzupełnij nagłówek i klienta, dodaj test bez opisu i kryterium, wygeneruj PDF → statystyka pokaże jeden zaliczony test, a dokument zaakceptowany odbiór.
    waga: istotne
    czego_nie_dowodzi: Nie rozstrzyga, czy pojedynczy niezaliczony test powinien bezwzględnie blokować odbiór.

  - id: Z32
    obszar: ux
    gdzie: src/utils/validateReport.js:109-131, src/pages/Reports.jsx:212-218, src/components/reports/CommissioningReport.jsx:555-629, src/components/common/Header.jsx:49-58
    co: Przycisk „Uzupełnij” bywa martwy — otwierać właściwy formularz z listy i zapewnić rzeczywiste cele nawigacji dla uruchomienia.
    dowod: Walidacja wykonuje wyłącznie getElementById i scrollIntoView, lista raportów nie zawiera sekcji formularza, a podsumowanie uruchomienia nie definiuje sec-header.
    scenariusz: Na liście wybierz PDF niekompletnego raportu i naciśnij Uzupełnij → okno znika, użytkownik pozostaje na liście bez przejścia do brakujących danych.
    waga: istotne
    czego_nie_dowodzi: Formularze serwisu i SAT/FAT mają część wymaganych identyfikatorów sekcji.

  - id: Z33
    obszar: kod
    gdzie: src/utils/pdf/core.js:964-968, src/utils/useReportPage.js:145-151, src/utils/syncPackage.js:601-603
    co: Udostępnienie ZIP raportu bez mediów tworzy plik PDF z zadeklarowanym typem application/zip — dobierać MIME i komunikat do rzeczywistego wyniku.
    dowod: assemblePackage zwraca PDF dla pustej listy mediów, a sharePackage przekazuje bezwarunkowo application/zip, które ma pierwszeństwo przed rozszerzeniem.
    scenariusz: Na telefonie wybierz Udostępnij ZIP dla raportu tekstowego → do systemowego okna trafia File z rozszerzeniem .pdf i typem ZIP.
    waga: istotne
    czego_nie_dowodzi: DO_ROZSTRZYGNIECIA pozostaje reakcja konkretnych aplikacji odbierających plik.

  - id: Z34
    obszar: dostepnosc
    gdzie: src/components/common/PhotoAnnotator.jsx:921-944, src/components/common/PhotoAnnotator.jsx:964-978, src/components/common/PackageImportDialog.jsx:15-22, src/components/common/Toast.jsx:53-79
    co: Edytor zdjęć i dialog importu nie zapewniają zarządzania fokusem analogicznego do potwierdzeń — zastosować wspólną dostępną powłokę dialogową.
    dowod: Pełnoekranowe nakładki są zwykłymi divami bez role=dialog i aria-modal, obsługa Escape w edytorze dotyczy jedynie textarea, podczas gdy Toast realizuje pułapkę i przywracanie fokusu.
    scenariusz: Otwórz edytor klawiaturą i przechodź Tabem przez kontrolki → kod nakładki nie ogranicza fokusu do edytora ani nie przywraca go po zamknięciu.
    waga: istotne
    czego_nie_dowodzi: DO_ROZSTRZYGNIECIA pozostaje dokładne zachowanie VoiceOver na iPhonie.

  - id: Z35
    obszar: ux
    gdzie: src/components/common/OnboardingTour.jsx:26-28, src/pages/Help.jsx:44-46, src/components/common/MediaUploader.jsx:363-384
    co: Pomoc i przewodnik obiecują edycję po dotknięciu miniatury, której obraz nie obsługuje — uczynić miniaturę przyciskiem edycji.
    dowod: openAnnotator wywołuje przycisk ołówka, element img nie ma obsługi kliknięcia.
    scenariusz: Nowy serwisant postępuje zgodnie z przewodnikiem i dotyka środka zdjęcia → nic się nie dzieje.
    waga: drobne
    czego_nie_dowodzi: Edycja jest dostępna przez ikonę ołówka, jeśli miniatura została wczytana.

  - id: Z36
    obszar: zdjecia
    gdzie: src/components/common/PhotoAnnotator.jsx:335-353, src/components/common/PhotoAnnotator.jsx:689-693
    co: Krótkie strzałki mają grot dłuższy od całego wskazania — ograniczyć długość grotu względem długości strzałki i połączyć go z trzonem.
    dowod: Długość grotu wynosi zawsze 3,5 × w. Przy średniej grubości 12 px w dopasowanym widoku daje 42 px, choć akceptowana jest strzałka długości 4 px.
    scenariusz: Narysuj średnią strzałkę długości 20 px przy dopasowaniu → koniec trzonu zostanie wyliczony 22 px za jej początkiem.
    waga: drobne
    czego_nie_dowodzi: Nie oznacza błędnego położenia samego czubka strzałki.

  - id: Z37
    obszar: kod
    gdzie: src/utils/pdf/core.js:241-245, src/utils/syncPackage.js:670-676, src/utils/analyticsExport.js:358-362, src/pages/Reports.jsx:347-353, src/pages/Start.jsx:109-115
    co: Kilka ścieżek omija repozytoryjną zasadę ustalania dnia — budować daty przez localDateOf lub todayLocal.
    dowod: Znaczniki nazw plików i stopki samodzielnie składają dzień z getFullYear, getMonth i getDate, a rozpoznawanie „dziś” używa toDateString.
    scenariusz: Wygeneruj backup i PDF oraz sprawdź datę edycji na obu listach → aplikacja korzysta z kilku niezależnych implementacji reguły dnia.
    waga: drobne
    czego_nie_dowodzi: Obecne wyrażenia wykorzystują czas lokalny, więc nie wykazano przesunięcia daty o dobę.

PROPOZYCJE:
  - id: P1
    obszar: zdjecia
    co: Wprowadzić lokalny szkic adnotacji przywracany po przerwaniu edycji.
    dlaczego: Niezatwierdzony tekst, kształty i kadr pozostają w stanie edytora, a autosave raportu nie otrzymuje ich do chwili zapisania zdjęcia.
    gdzie_w_kodzie: src/components/common/PhotoAnnotator.jsx:129-141, src/components/common/PhotoAnnotator.jsx:866-909, src/utils/useAutoSave.js:153-180
    koszt: sredni
    ryzyko: Szkic musi mieć identyfikator zdjęcia i wersję bazy, aby nie przywrócić starej nakładki na zmieniony obraz.

  - id: P2
    obszar: zdjecia
    co: Dodać numerowane znaczniki z automatyczną legendą pod zdjęciem w PDF.
    dlaczego: Przy kilku usterkach na jednym zdjęciu użytkownik może wskazać miejsca numerami bez zasłaniania szczegółów obszernym tekstem.
    gdzie_w_kodzie: src/components/common/PhotoAnnotator.jsx:22-29, src/components/common/PhotoAnnotator.jsx:295-333, src/utils/pdf/core.js:773-792
    koszt: sredni
    ryzyko: Numeracja musi pozostać spójna po usuwaniu, cofaniu i ponownej edycji.

  - id: P3
    obszar: zdjecia
    co: Dodać narzędzie „Powiększenie detalu” zachowujące zdjęcie ogólne i osobny wycinek w załączniku.
    dlaczego: Wspólny obraz całej maszyny daje kontekst, a osobne powiększenie pozwala pokazać numer części, wskazanie HMI lub niewielką usterkę.
    gdzie_w_kodzie: src/components/common/PhotoAnnotator.jsx:741-775, src/utils/pdf/core.js:756-793
    koszt: sredni
    ryzyko: Dodatkowy wycinek zwiększy liczbę obrazów oraz rozmiar dokumentu.

  - id: P4
    obszar: pdf
    co: Renderować wektory bezpośrednio na obrazie przygotowanym do PDF i dodać podgląd rzeczywistych grubości wydruku.
    dlaczego: Przy obecnym przeliczeniu grubości identyczny preset daje różne wyniki zależnie od wymiarów ekranu, a oznaczenia przechodzą przez kolejne kodowanie JPEG.
    gdzie_w_kodzie: src/components/common/PhotoAnnotator.jsx:611-616, src/components/common/PhotoAnnotator.jsx:899-912, src/utils/imageScale.js:10-38, src/utils/pdf/core.js:773-789
    koszt: duzy
    ryzyko: Potrzebna jest zgodność renderowania starszych raportów zawierających już spłaszczone adnotacje.

  - id: P5
    obszar: zdjecia
    co: Dodać nieprzezroczystą maskę do zasłaniania fragmentów zdjęcia w eksporcie dla klienta.
    dlaczego: Obecny zestaw narzędzi umożliwia obrysowanie obszaru, ale nie zawiera narzędzia przeznaczonego do ukrycia fragmentu ekranu HMI lub dokumentu.
    gdzie_w_kodzie: src/components/common/PhotoAnnotator.jsx:22-29, src/components/common/PhotoAnnotator.jsx:295-333, src/utils/pdf/core.js:979-985, src/utils/syncPackage.js:158-186
    koszt: sredni
    ryzyko: Trzeba jednoznacznie rozróżnić eksport dla klienta od pliku roboczego zawierającego czystą bazę.

  - id: P6
    obszar: ux
    co: Przygotować mobilny pasek edytora z celami dotykowymi minimum 44 × 44 px i uwzględnieniem safe-area.
    dlaczego: Wspólny btn-icon ma 44 px, natomiast edytor stosuje własne w-8, w-9 i małe przyciski tekstowe, a jego dolny pasek nie uwzględnia insetu stosowanego przez TabBar.
    gdzie_w_kodzie: src/index.css:38-53, src/components/common/PhotoAnnotator.jsx:946-952, src/components/common/PhotoAnnotator.jsx:985-1057, src/components/common/TabBar.jsx:24-27
    koszt: sredni
    ryzyko: Powiększenie wszystkich kontrolek bez zmiany układu ograniczy powierzchnię zdjęcia.

  - id: P7
    obszar: zdjecia
    co: Dodać obwódkę kontrastową strzałek i figur oraz osobny wybór grubości obwódki.
    dlaczego: Tekst ma kontrastowy obrys, natomiast strzałka, prostokąt i elipsa korzystają z pojedynczego koloru, który może pokrywać się z tłem maszyny.
    gdzie_w_kodzie: src/components/common/PhotoAnnotator.jsx:295-330, src/components/common/PhotoAnnotator.jsx:335-353
    koszt: maly
    ryzyko: Zbyt szeroka obwódka może przesłonić małe detale.

  - id: P8
    obszar: wydajnosc
    co: Pobierać oryginały dla PDF dopiero po sprawdzeniu cache i wyłącznie dla brakujących wersji.
    dlaczego: Obecnie trzy magazyny odczytywane są równolegle dla całej listy, również gdy wszystkie zdjęcia mają już gotowe medium.
    gdzie_w_kodzie: src/utils/pdf/core.js:130-154, src/utils/imageStore.js:66-87
    koszt: maly
    ryzyko: Przy całkowicie pustym cache dojdzie dodatkowy etap odczytu.

  - id: P9
    obszar: wydajnosc
    co: Ograniczyć przerysowywanie do klatek animacji i uprościć zapis długich linii odręcznych.
    dlaczego: Każdy punkt rysowania kopiuje dotychczasową tablicę, a kolejne odświeżenie ponownie rysuje bazę i wszystkie kształty. Dla n punktów samo kopiowanie narasta proporcjonalnie do n².
    gdzie_w_kodzie: src/components/common/PhotoAnnotator.jsx:312-318, src/components/common/PhotoAnnotator.jsx:461-480, src/components/common/PhotoAnnotator.jsx:535, src/components/common/PhotoAnnotator.jsx:659-664
    koszt: sredni
    ryzyko: Nadmierne uproszczenie linii pogorszy dokładność wskazania drobnych elementów.

  - id: P10
    obszar: ux
    co: Wyświetlać rzeczywisty postęp przygotowania zdjęć w postaci „Zdjęcie 8 z 24” oraz informację o użytych miniaturach zastępczych.
    dlaczego: Obecny overlay zmienia komunikaty co 1,5 s niezależnie od wykonanej pracy, a awaryjne użycie miniatury jest logowane tylko w konsoli.
    gdzie_w_kodzie: src/components/common/LoadingOverlay.jsx:7-21, src/utils/pdf/core.js:142-159
    koszt: sredni
    ryzyko: Postęp zdjęć należy oddzielić od pozostałego czasu składania dokumentu.

  - id: P11
    obszar: ux
    co: Dodać w nawigacji sekcji skrót „PDF / Wyślij” prowadzący do końcowego paska akcji.
    dlaczego: Ze Startu do formularza prowadzi jeden tap skrótu albo dwa przez Nowy raport, następnie jeden tap uruchamia eksport, ale w długim formularzu dotarcie do statycznego paska wymaga przewijania.
    gdzie_w_kodzie: src/pages/Start.jsx:165-185, src/pages/NewReport.jsx:38-43, src/components/common/SectionNav.jsx:84-101, src/components/common/ReportActionBar.jsx:35-65, src/index.css:137-144
    koszt: maly
    ryzyko: Dodatkowy skrót powinien pozostać widoczny przy przewijaniu poziomym listy sekcji.

  - id: P12
    obszar: dostepnosc
    co: Powiązać etykiety z polami, wskazywać błędy przy konkretnym polu i przenosić tam fokus po walidacji.
    dlaczego: Wspólne pola nagłówka i klienta mają oddzielne etykiety bez htmlFor, a nawigacja walidacji wskazuje sekcję, co utrudnia poprawienie pojedynczego braku.
    gdzie_w_kodzie: src/components/common/Header.jsx:65-100, src/components/common/ClientLocationFields.jsx:15-27, src/utils/validateReport.js:109-131
    koszt: sredni
    ryzyko: Powtarzalne sekcje wymagają unikalnych identyfikatorów pól.

  - id: P13
    obszar: ux
    co: Udostępniać dokładnie tę wersję PDF, którą użytkownik zaakceptował w podglądzie, po sprawdzeniu jej aktualności.
    dlaczego: Podgląd przechowuje gotowy dokument, lecz jego przyciski wywołują ponowne generowanie, co powtarza pracę i umożliwia zmianę zawartości między kontrolą a wysyłką.
    gdzie_w_kodzie: src/utils/useReportPage.js:197-213, src/components/common/ReportActionBar.jsx:133-141, src/utils/useReportPage.js:123-150
    koszt: sredni
    ryzyko: Trzeba zachować bramkę walidacji i unieważniać podgląd po zmianie danych.

  - id: P14
    obszar: ux
    co: Rozdzielić rejestrację chwili wznowienia maszyny od późniejszego uzupełniania dokumentacji zatrzymania.
    dlaczego: Obecnie koniec zatrzymania jest ustalany podczas zapisu całego wpisu, więc czas wykonywania zdjęć i opisywania zdarzenia może wejść do czasu przestoju.
    gdzie_w_kodzie: src/components/reports/CommissioningReport.jsx:167-190, src/components/reports/CommissioningReport.jsx:526-546
    koszt: sredni
    ryzyko: Interfejs musi jednoznacznie pokazywać, że pomiar przestoju już się zakończył.

OCENA_SILNIKA_ZDJEC: |
  W wersji 1.29 zachowałbym obecny silnik i poprawił model zapisu oraz przekształcenia obrazu (src/utils/version.js:7, src/components/common/PhotoAnnotator.jsx:87-104).
  Architektura oparta na współrzędnych obrazu, wektorach i osobnej bazie jest dobrym fundamentem, a podstawowe przeliczenia CSS → obraz oraz uwzględnienie DPR podczas renderowania są wzajemnie zgodne (src/components/common/PhotoAnnotator.jsx:182-193, src/components/common/PhotoAnnotator.jsx:475-480).
  Historia obsługuje 60 operacji wektorowych, jednak kadr i obrót zerują historię, więc użytkownik nie może cofnąć tych operacji ani wcześniejszych zmian w tej sesji (src/components/common/PhotoAnnotator.jsx:34, src/components/common/PhotoAnnotator.jsx:58-81, src/components/common/PhotoAnnotator.jsx:770-798).
  Przy prawidłowo zachowanej czystej bazie kolejne edycje samych adnotacji nie kumulują kompresji poprzedniego spłaszczonego JPEG, natomiast kolejne zapisane przekształcenia bazy JPEG mogą ją kumulować (src/components/common/MediaUploader.jsx:82-95, src/components/common/PhotoAnnotator.jsx:883-912).
  Na typowej ścieżce edytowanego JPEG obraz wynikowy jest kodowany z jakością 0,92, a następnie wersja PDF z jakością 0,88 i ograniczeniem 1200 × 900 px, podczas gdy miniatura 400 × 300 px ma jakość 0,70 (src/components/common/PhotoAnnotator.jsx:911-912, src/utils/imageScale.js:10-38, src/utils/imageCompressor.js:1-3).
  Policzyłem, że dla zdjęcia 4000 × 3000 px wyświetlanego przy dopasowaniu na szerokości 400 px średnia kreska zajmie około 4,72 mm w załączniku o wysokości zdjęcia 118 mm, a przy szerokości widoku 1000 px około 1,89 mm (src/components/common/PhotoAnnotator.jsx:16-20, src/components/common/PhotoAnnotator.jsx:611, src/utils/pdf/core.js:773).
  Przy wielu zdjęciach korzystne są sekwencyjne skalowanie oraz jawne zwalnianie zasobów w imageScale, ale edytor wymaga analogicznego gospodarowania pamięcią (src/utils/pdf/core.js:138-159, src/utils/imageScale.js:17-23, src/components/common/PhotoAnnotator.jsx:886-912).
  Obsługa gestów wykorzystuje pointer capture i touch-action none, lecz nie rozróżnia rodzaju wskaźnika ani nie zapewnia odrzucania przypadkowego kontaktu dłoni na poziomie aplikacji (src/components/common/PhotoAnnotator.jsx:581-594, src/components/common/PhotoAnnotator.jsx:933-943).
  Oba pokazane zastosowania pdf.js korzystają ze wspólnego loadera legacy, zgodnie z regułą repozytorium (src/components/common/PdfPreview.jsx:2, src/utils/pdfAttachment.js:1, src/utils/pdfjs.js:12-17).
  Największą słabością jest możliwość rozjechania się czystej bazy, adnotacji, miniatury i obrazu eksportowego, dlatego przed dodawaniem narzędzi wdrożyłbym poprawki Z1–Z9.

BRAKUJE:
  - DO_ROZSTRZYGNIECIA — rzeczywiste próbki HEIC, HEIF i JPEG z różnymi orientacjami EXIF, pobrane bezpośrednio z aparatu, galerii i Plików iPhone'a. Wszystkie trzy ścieżki dekodowania wykorzystują Image bez jawnej obsługi EXIF (src/utils/imageCompressor.js:14-40, src/components/common/PhotoAnnotator.jsx:196-227, src/utils/imageScale.js:12-49).
  - DO_ROZSTRZYGNIECIA — pomiary rzeczywistego szczytu pamięci, liczby aktywnych canvasów, czasu edycji i generowania PDF dla 12 MP, 48 MP oraz serii 20–30 zdjęć na docelowych modelach iPhone'a. Limit opisany w src/components/common/PhotoAnnotator.jsx:36-39 jest założeniem autora kodu.
  - DO_ROZSTRZYGNIECIA — testy Safari i PWA po zmianie orientacji, podczas otwierania klawiatury, przy pinch oraz jednoczesnym kontakcie rysika i dłoni. Manifest deklaruje orientację portrait (vite.config.js:52-63).
  - DO_ROZSTRZYGNIECIA — rzeczywiste wymiary dotykowe po zastosowaniu CSS, widoczność kontrolek względem safe-area, kontrast trybu ciemnego i zachowanie VoiceOver na urządzeniu.
  - DO_ROZSTRZYGNIECIA — kontrolne wydruki PDF w skali 1:1 ze zdjęciami HMI, tabliczek znamionowych i drobnych usterek, pozwalające ocenić faktyczną czytelność adnotacji.
  - DO_ROZSTRZYGNIECIA — typy MIME Blobów zwracanych przez używaną wersję JSZip przy imporcie oraz wynik ponownego eksportu takich miniaturek (src/utils/syncPackage.js:114-120, src/utils/syncPackage.js:421-429, src/utils/syncPackage.js:504-512).
  - Brak treści 61 testów E2E i APLIKACJA.md uniemożliwia ocenę pokrycia wykrytych scenariuszy oraz zgodności z dodatkowymi wymaganiami produktu. Werdykt dotyczy statycznego audytu dostarczonego wyciągu.
```
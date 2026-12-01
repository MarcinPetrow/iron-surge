# Edytor map Iron Surge

## Zakres pierwszej wersji

Zakładka **Edytor map** pozwala rozpocząć od szablonu kampanii albo pustej mapy, ustawić teren i cele, a następnie uruchomić misję testową z poziomu edytora. Mapę można zapisać lokalnie i przekazać jako plik. Gra używa tej samej definicji mapy w podglądzie, próbie i późniejszej rozgrywce sieciowej.

Pierwsza wersja obejmuje obszary wysokości, drogi prostokątne, jeden pas wody lub lawy z mostami i wyspami, scenerię z katalogu, punkty startowe, przeciwników, skrzynki, cele i ewakuację. Parametry mgły, oświetlenia i roślinności pochodzą z wybranego profilu. Pędzel wysokości i dowolne kontury akwenów są kolejnym etapem.

## Dostępna wersja robocza

W menu **Edytor map** otwórz szablon kampanii lub pustą mapę. Kliknij znacznik w scenie 3D albo wybierz obiekt z listy. Przycisk **Umieść w scenie** pozwala dodać obiekt w punkcie wskazanym na terenie. Pozycję możesz zmienić przez przeciąganie lub wpisując współrzędne. **Eksportuj** zapisuje kopię `.ironmap.json`, a **Importuj** otwiera plik jako projekt roboczy. **Testuj mapę** uruchamia próbę z bieżącej definicji. Wynik próby nie zapisuje się w kampanii.

Format pierwszej wersji przechowuje promień kwadratowej mapy w metrach, numer profilu wizualnego, seed, pas zagrożenia i listę obiektów z identyfikatorami. Kampanijne tory i stałe obiekty kaldery są przypisane do szablonu.

Filtry warstw określają, które obiekty można zaznaczyć w scenie i na liście. Wiele obiektów możesz zaznaczyć klawiszem Shift, prostokątem w scenie lub z listy wielokrotnego wyboru. Przeciągnięcie jednego zaznaczonego obiektu przesuwa całą grupę. Jedno cofnięcie przywraca jej poprzednie położenie. Przycisk **Obróć o 90°** zmienia orientację prostokątnych dróg, wysp, wzniesień i kontenerów.

**Scena 3D** pokazuje teren i modele z bieżącej definicji. Kamerę można obracać, przesuwać i przybliżać oraz skierować na zaznaczony obiekt. Nakładki pokazują wysokości w metrach, bryły kolizji oraz miejsca zajęte przez wodę lub lawę. Przesuwane modele podążają za kursorem w scenie. Powierzchnie dróg, przepraw, wysp i wzniesień dostają w trakcie gestu tymczasowy podgląd w nowym miejscu. Dokładna geometria terenu przelicza się po upuszczeniu. Po powrocie z próby kamera i zaznaczenie pozostają w edytorze.

**Sprawdź przejazd** podaje osobno dla gąsienic i poduszkowca liczbę celów dostępnych z pozycji strzeleckiej oraz dostępność ewakuacji. Kliknięcie ostrzeżenia kieruje kamerę w odpowiednie miejsce. Po każdej zmianie mapy wyniki są czyszczone.

## Praca nad mapą

| Widok | Działania |
| --- | --- |
| Scena 3D | Umieszczanie obiektów na terenie, zaznaczanie pojedynczych obiektów i grup oraz przesuwanie z opcjonalnym przyciąganiem co 5 m. Swobodna kamera, oświetlenie gry oraz nakładki wysokości, kolizji i stref zagrożeń. |
| Właściwości | Wybór modelu z katalogu, wymiary, wariant lub seed, typ celu i profil przeciwnika. Pola współrzędnych do dokładnego pozycjonowania. |
| Testuj mapę | Uruchomienie kopii roboczej w grze. Powrót zachowuje kamerę, zaznaczenie i historię edycji. |

Przeciągnięcie grupy obiektów zapisuje jedną operację cofania. Podczas przeciągania scena pokazuje model i jego obrys w nowym położeniu. Po upuszczeniu edytor zatwierdza zmianę i aktualizuje teren. Lista błędów wskazuje problem na mapie po kliknięciu i pokazuje, które pozycje blokują test.

## Format i integracja z grą

Eksport ma rozszerzenie `.ironmap.json`. Plik zawiera `schemaVersion`, `generatorVersion`, `mapId`, `title`, `seed`, rozmiar, profil wizualny oraz dane świata. Współrzędne `x` i `z` są w metrach. Obiekty mają trwałe identyfikatory, dzięki którym zmiana pozycji lub kolejności w edytorze zachowuje odwołania. Typy scenerii i pojazdów wskazują wpisy w katalogach gry. Import przyjmuje dane JSON i sprawdza typy, limity, zakres współrzędnych oraz poprawność odwołań przed zastąpieniem projektu roboczego.

- `maps.js` otrzymuje adapter z definicji mapy do struktury używanej przez `GroundGrid` i `makeTerrain`. Cztery mapy kampanii pozostają przypadkami testowymi dla adaptera. Własne mapy wybierają jawny profil terenu i roślinności. Obecny indeks misji służy wyłącznie warstwie zgodności z kampanią.
- `game.js` otrzymuje wejście do uruchomienia misji z definicji. Test edytora tworzy osobną sesję i pomija zapis postępu kampanii.
- Geometria terenu, kolizje, drogi, woda i LOD powstają ze wspólnych danych. Dla dużej mapy podgląd ogranicza przebudowę do zmienionych fragmentów i sąsiadujących krawędzi. Gdy zmienia się siatka próbek lub globalny profil, edytor planuje pełną przebudowę po zakończeniu gestu. W grze źródłem wysokości pozostaje `GroundGrid`.

Projekt roboczy trafia do IndexedDB po zakończonych operacjach. Interfejs pokazuje stan zapisu i umożliwia pobranie kopii. Edytor działa jako część obecnej statycznej gry. [Specyfikacja IndexedDB](https://www.w3.org/TR/IndexedDB/)

## Walidacja mapy

Test blokują brak startu, wymaganego celu lub ewakuacji, nieprawidłowe odwołania, podwójne identyfikatory i punkty startowe w przeszkodzie lub płynie. Walidator ostrzega o odciętym celu, zbyt wąskim przejeździe, stromym podjeździe i nakładających się budynkach. Próbna analiza tras próbuje ruchu na siatce z kolizjami kadłuba. Trasa gąsienicami omija płyn, poduszkowiec może przez niego przejechać. Analiza używa siatki próbek i nie symuluje skoków, walki ani pełnego manewrowania na zakrętach. Ostrzeżenia o trasie wymagają potwierdzenia w rozgrywce, zwłaszcza gdy mapa obejmuje skoki.

## Wdrożenie i odbiór

1. Zdefiniować schemat, adapter czterech misji i testy zgodności terenu, kolizji oraz punktów misji.
2. Dodać edycję w scenie 3D, cofanie, zapis, import i eksport. Otworzyć po restarcie przeglądarki projekt z zachowanymi obiektami i wynikami walidacji.
3. Dodać nakładki diagnostyczne i test mapy. Potwierdzić przejazd gąsienicami po moście, przeprawę poduszkowcem i powrót z próby bez utraty zmian.
4. Zmierzyć responsywność edycji na mapie wielkości Pasa przemysłowego i sprawdzić granice fragmentów terenu podczas zmiany LOD.

Wersja sieciowa używa dokładnie tego samego pliku i wersji generatora. Zasady potwierdzania zgodności wersji opisuje [projekt multiplayera](multiplayer.md).

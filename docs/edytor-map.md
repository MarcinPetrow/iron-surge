# Edytor map Iron Surge

## Zakres pierwszej wersji

Zakładka **Edytor map** pozwala rozpocząć od szablonu kampanii albo pustej mapy, ustawić teren i cele, a następnie uruchomić misję testową z poziomu edytora. Mapę można zapisać lokalnie i przekazać jako plik. Gra używa tej samej definicji mapy w podglądzie, próbie i późniejszej rozgrywce sieciowej.

Pierwsza wersja obejmuje obszary wysokości, drogi prostokątne, jeden pas wody lub lawy z mostami i wyspami, scenerię z katalogu, punkty startowe, przeciwników, skrzynki, cele i ewakuację. Profil mapy określa roślinność, domyślne oświetlenie i mgłę. Pędzel wysokości i dowolne kontury akwenów są kolejnym etapem.

## Dostępna wersja robocza

W menu **Edytor map** otwórz szablon kampanii lub pustą mapę. Kliknij znacznik w scenie 3D albo wybierz obiekt z listy. Przycisk **Umieść w scenie** pozwala dodać obiekt w punkcie wskazanym na terenie. Pozycję możesz zmienić przez przeciąganie lub wpisując współrzędne. **Eksportuj** zapisuje kopię `.ironmap.json`, a **Importuj** otwiera plik jako projekt roboczy. **Testuj mapę** uruchamia próbę z bieżącej definicji. Wynik próby nie zapisuje się w kampanii.

Format pierwszej wersji przechowuje promień kwadratowej mapy w metrach, numer profilu wizualnego, seed, pas zagrożenia i listę obiektów z identyfikatorami. Kampanijne tory i stałe obiekty kaldery są przypisane do szablonu.

Filtry warstw określają, które obiekty można zaznaczyć w scenie i na liście. Wiele obiektów możesz zaznaczyć klawiszem Shift, prostokątem w scenie lub z listy wielokrotnego wyboru. Przeciągnięcie jednego zaznaczonego obiektu przesuwa całą grupę. Jedno cofnięcie przywraca jej poprzednie położenie. Przycisk **Obróć o 90°** zmienia orientację prostokątnych dróg, wysp, wzniesień i kontenerów.

**Scena 3D** pokazuje teren i modele z bieżącej definicji. Kamerę można obracać, przesuwać i przybliżać oraz skierować na zaznaczony obiekt. Nakładki pokazują wysokości w metrach, bryły kolizji oraz miejsca zajęte przez wodę lub lawę. Przesuwane modele podążają za kursorem w scenie. Powierzchnie dróg, przepraw, wysp i wzniesień dostają w trakcie gestu tymczasowy podgląd w nowym miejscu. Dokładna geometria terenu przelicza się po upuszczeniu. Po powrocie z próby kamera i zaznaczenie pozostają w edytorze.

**Sprawdź przejazd** podaje osobno dla gąsienic i poduszkowca liczbę celów dostępnych z pozycji strzeleckiej oraz dostępność ewakuacji. Kliknięcie ostrzeżenia kieruje kamerę w odpowiednie miejsce. Po każdej zmianie mapy wyniki są czyszczone.

**Oświetlenie** pozwala wybrać dzień, zachmurzenie, zachód słońca lub noc. Opcja **Z profilu mapy** przywraca oświetlenie i mgłę wynikające z profilu terenu. **Ekspozycja (EV)** rozjaśnia lub przyciemnia obraz w zakresie od −1,5 do +1,5. Podgląd stosuje zmiany bez przeliczania terenu. Wybrane wartości trafiają do projektu roboczego i pliku mapy w opcjonalnym polu `lighting`. Starsze pliki korzystają z profilu mapy i ekspozycji 0 EV.

Aby doświetlić fragment mapy, wybierz nowy obiekt **Światło punktowe** i użyj **Umieść w scenie**. Właściwości lampy obejmują wysokość nad terenem (0,5–30 m), barwę (neutralną, chłodną lub ciepłą) i natężenie (0,25–4). Znacznik należy do warstwy **Sceneria**. W WebGL lampy korzystają z limitu **Światła otoczenia** w ustawieniach grafiki. W trybie Canvas 2D można zmieniać ustawienia i położenie lamp, a ich efekt jest widoczny w WebGL.

W polu **Panorama HDR (.hdr)** można wczytać panoramę Radiance RGBE 2:1, maksymalnie 4096 × 2048 pikseli i 40 MiB. **Korekta importu HDR (EV)** określa jasność odbić podczas przetwarzania panoramy. Edytor zapisuje gotowe tekstury w projekcie roboczym i pliku mapy. Panorama zmienia odbicia na pancerzu. Wyeksportowana mapa zawiera tekstury potrzebne do odtworzenia odbić. **Usuń panoramę HDR** przywraca oświetlenie wynikające z ustawień grafiki i profilu mapy.

Odbicia z zapisanej panoramy działają w WebGL przy jakości **Średniej**, **Wysokiej** i **Ultra**. W ustawieniach **Własnych** włącza je opcja **Odbicia pancerza z mapy HDR**. Preset **Niska** pomija te tekstury.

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

## Generowanie mapy miasta

W edytorze wybierz **Generuj z mapy miasta**, wyszukaj miejscowość albo wklej link z widocznymi w adresie współrzędnymi. Możesz również wpisać współrzędne w kolejności szerokość, długość. Przesuń środek ramki i ustaw jej bok od 200 m do 10 km. Wyniki wyszukiwania pokazują region i kraj, żeby rozróżnić miejscowości o tej samej nazwie.

1. **Wybór obszaru.** Podkład pochodzi z OpenFreeMap. Wyszukiwanie po zatwierdzeniu formularza korzysta z publicznego Photon i pamięta wyniki w trakcie sesji. Współrzędne i link do mapy działają też przy braku dostępu do wyszukiwarki. Usługi są odpytywane z przeglądarki. Hosting gry pozostaje na GitHub Pages. [OpenFreeMap](https://openfreemap.org/quick_start/) · [Photon](https://github.com/komoot/photon#demo-server)
2. **Warstwa miejska.** Sprawdzić dostępność i kompletność geometrii Overture dla ulic, obrysów budynków, wody i odcinków oznaczonych jako mosty. Pobierać dane dla wycinka, przeliczać je na lokalne metry i przycinać na krawędzi. Wyświetlać informację o brakujących warstwach. Dzielić geometrię na fragmenty do renderowania i zapytań kolizji. Budynki otrzymują uproszczone bryły. Mosty muszą mieć przejezdny pomost także przy kolizji z obszarem wody. [Kafle Overture](https://docs.overturemaps.org/examples/overture-tiles/) · [Atrybucja i licencje Overture](https://docs.overturemaps.org/attribution/)
3. **Ukształtowanie terenu.** Z próbek wysokości zbudować siatkę używaną wspólnie przez scenę 3D, fizykę i analizę przejazdu. Dopasować ulice do terenu, a pomosty do dojazdów. Jeżeli wysokości są niedostępne, pokazać komunikat i umożliwić wybór płaskiej mapy. [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/)
4. **Propozycja misji.** Dobrać start, fikcyjne cele gry i ewakuację na podstawie przejezdności. Sprawdzić, czy znajdują się na dostępnym terenie i poza kolizjami. Jeżeli obszar nie pozwala ułożyć całej misji, pokazać powód. W edytorze można przesunąć każdy punkt i ponownie uruchomić analizę.
5. **Format, test i publikacja.** Dodać wersję formatu z osobną warstwą miejską i obsługą obecnych plików. Eksport ma zawierać geometrię, wysokości i wymagane oznaczenia źródeł, żeby otwarcie mapy i test działały również offline. Sprawdzić rozmiar pliku i zgodność z multiplayerem. Przetestować gęstą zabudowę, miasto z rzeką i mostami, obszar górzysty oraz maksymalną ramkę przed publikacją.

Podczas generowania widać postęp pobierania poszczególnych warstw. Przerwanie pobierania zachowuje ramkę. Gdy zawiedzie wyłącznie warstwa wysokości, przycisk **Użyj płaskiego terenu** wykorzystuje już pobrane ulice, zabudowę i wodę. Przycisk **Pokaż ramkę** dopasowuje podkład do wycinka.

Warstwa miejska jest zapisywana w formacie 2 i zachowuje lokalną skalę 1:1. Duży wycinek może zostać uproszczony, gdy przekroczy budżet geometrii. Kolizje pojazdów i strzałów korzystają z uproszczonego obrysu budynku. Pomosty powstają z oznaczonych odcinków dróg. Po wygenerowaniu punkty misji można przesuwać w istniejącej scenie 3D. Eksport miejski ma limit 16 MB i zawiera dane potrzebne do ponownego otwarcia offline. Próba mapy miejskiej uruchamia się z edytora. Obecne pokoje multiplayer używają mapy kampanii.

Głębokość wody na mapach miejskich jest szacowana na podstawie odległości od brzegu. Zaczyna się od zera i stopniowo rośnie w głąb koryta. Nakładka **Wysokości** pokazuje szacowaną głębokość i wysokość dna. Analiza przejazdu uwzględnia płytkie brody, a na mostach pojazd porusza się po pomoście.

Przycisk **Północ u góry** ustawia podgląd 3D zgodnie z kierunkami podkładu. Starsze projekty są przy otwarciu przenoszone do poprawnej orientacji wraz z obiektami i wysokościami.

Nowy import zachowuje wyspy i do 8192 punktów na obrys wody. O szczegółowości decydują również źródłowe kafle Overture i budżet geometrii wycinka. Brakujące szczegóły w starszym pliku można uzyskać przez ponowny import wycinka. [Dane wód Overture](https://docs.overturemaps.org/schema/reference/base/water/)

Generator dodaje drzewa, krzewy, kwiaty i kępy trawy na odsłoniętym terenie oraz latarnie i ławki przy części ulic. Podgląd 3D i rozgrywka rysują też pojedyncze źdźbła na pobliskim otwartym terenie. Rozmieszczenie jest powtarzalne dla tej samej mapy i seeda. Roślinność i wyposażenie ulic są generowaną scenerią.

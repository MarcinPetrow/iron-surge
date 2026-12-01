# Multiplayer Iron Surge na GitHub Pages

## Hosting i wariant pierwszej wersji

Iron Surge pozostaje pod obecnym adresem GitHub Pages. Strona, renderer, interfejs pokoi i pliki map nadal są zasobami statycznymi. GitHub Pages może dostarczyć klienta, a symulację wspólnego meczu uruchamia przeglądarka gospodarza lub osobny proces. [GitHub Docs o GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)

Pierwszy zakres to prywatna kooperacja dla 2–4 osób na jednej istniejącej mapie. Zespół realizuje wspólne cele i ewakuację. Gracz, którego pojazd zatonie albo zostanie zniszczony, przechodzi w obserwację. Misja kończy się porażką, gdy wszyscy uczestnicy zostaną wyeliminowani. Pierwsza wersja używa sesji gościnnych i prywatnych pokoi.

| Warunek | Transport i autorytet | Skutek dla graczy |
| --- | --- | --- |
| Można dodać usługę gry obok obecnego hostingu strony | Zalecany wariant dla pokoi z zaproszeniami. Osobny proces utrzymuje pokoje i rozstrzyga mecz. Przeglądarki łączą się z nim przez `wss://`. | Dołączenie kodem, wspólne zasady dla wszystkich i możliwość wznowienia po krótkim zerwaniu połączenia. |
| Cały projekt ma działać bez dodatkowej usługi | Lokalny prototyp WebRTC DataChannel. Gracze ręcznie wymieniają ofertę i odpowiedź wraz z zebranymi kandydatami ICE. Gospodarz rozstrzyga mecz. | Dostępność zależy od sieci graczy. Część połączeń wymaga TURN. Zamknięcie karty gospodarza kończy sesję, a wyniki zależą od jego klienta. |

WebSocket wymaga osiągalnego procesu po stronie serwera. WebRTC wymaga wymiany danych sygnalizacyjnych i ustalenia drogi połączenia. Ręczna wymiana zastępuje usługę sygnalizacji w prototypie. [RFC 6455 o WebSocket](https://www.rfc-editor.org/rfc/rfc6455.html) · [Specyfikacja WebRTC](https://www.w3.org/TR/webrtc/) · [RFC 8445 o ICE](https://www.rfc-editor.org/rfc/rfc8445.html)

## Autorytet meczu i synchronizacja

Obecna pętla `game.js` łączy wejście, symulację i renderowanie. Wydzielić wspólny krok symulacji bez DOM, WebGL i audio. Kampania wywołuje go lokalnie. Proces sieciowy albo gospodarz wywołuje go ze sterowaniem wszystkich graczy, początkowo w stałym kroku 30 Hz. Autorytet rozstrzyga ruch, trafienia, amunicję, HP, zatonięcie, AI, zniszczenia przeszkód i zakończenie misji. Klienci otrzymują wyniki i odtwarzają dym, odłamki, cienie oraz LOD lokalnie.

| Komunikat | Zawartość |
| --- | --- |
| `join` i `ready` | Kod pokoju, wersja protokołu, wersja zasad, identyfikator mapy, wersja generatora i hash pliku. Gotowość po zbudowaniu mapy. |
| `input` | Kolejny numer, kierunek jazdy, celowanie, klawisze akcji i stan strzału. Zdarzenia takie jak przełączenie poduszkowca mają identyfikator do deduplikacji. |
| `snapshot` | Numer kroku, ostatnie potwierdzone wejście i stan istotnych jednostek oraz celów. Wstępnie 15 aktualizacji na sekundę. |
| Zdarzenia i pełny stan | Identyfikatory trafień, zmian obiektów i wyniku misji. Pełny stan przy dołączeniu lub wznowieniu resetuje lokalny bufor. |

Klient natychmiast przewiduje ruch własnego czołgu i koryguje go po potwierdzeniu wejścia. Pozostałe pojazdy interpoluje między migawkami z początkowym buforem około 100 ms. Stan wynikający z niepotwierdzonych strzałów ogranicza się do lokalnego efektu wizualnego. Dla trybu `wss://` autorytet sprawdza dozwolone akcje, tempo wejścia, rozmiar komunikatów i uprawnienie do pokoju. Przy rosnącej kolejce wysyłki pomija przestarzałe migawki przed zapisaniem ich do połączenia.

Mapa jest identyfikowana przez hash SHA-256 uzgodnionych bajtów pliku, wersję generatora i wersję zasad. MVP używa jednej mapy dostarczanej razem z klientem. Własne pliki z [edytora map](edytor-map.md) można dodać po wdrożeniu wspólnej walidacji i uzgodnieniu sposobu dystrybucji. Sesja startuje, gdy wszystkim klientom zgadzają się wersje i potwierdzili gotowość.

## Wdrożenie i odbiór

1. Uruchomić wspólną symulację w dwóch kartach na komputerze. Porównać wyniki ruchu, strzałów, zniszczeń i zatonięcia z kampanią.
2. Dodać prywatny pokój i transport. W wariancie serwerowym ustawić adres usługi w konfiguracji klienta i testować lokalnie przez HTTP oraz `ws://127.0.0.1`. Przy publikacji użyć `wss://`, sprawdzać nagłówek `Origin` i wydawać tokeny wznowienia przypisane do sesji. W wariancie WebRTC sprawdzić wymianę sygnalizacji w obie strony i czytelny komunikat po nieudanym połączeniu.
3. Przeprowadzić mecz między dwiema sieciami oraz próbę dla czterech klientów. Sprawdzić opóźnienie 100–180 ms, krótkie zerwanie, niezgodność mapy i rozdzielenie wyników uczestników po zatonięciu jednego z nich. W trybie serwerowym sprawdzić wznowienie z pełnego stanu i jednorazowe naliczenie zniszczenia celu.

Wybór i uruchomienie dodatkowej usługi sieciowej wymaga zgody właściciela. Publiczny adres gry pozostaje adresem z GitHub Pages.

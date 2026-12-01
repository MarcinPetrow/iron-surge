# Multiplayer Iron Surge na GitHub Pages

## Hosting i wariant pierwszej wersji

Iron Surge pozostaje pod obecnym adresem GitHub Pages. Strona, renderer, interfejs pokoi i pliki map nadal są zasobami statycznymi. GitHub Pages udostępnia klienta. Symulację wspólnego meczu prowadzi przeglądarka gospodarza. [GitHub Docs o GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)

Pierwszy zakres to prywatna kooperacja dla 2–4 osób na jednej istniejącej mapie. Zespół realizuje wspólne cele i ewakuację. Gracz, którego pojazd zatonie albo zostanie zniszczony, przechodzi w obserwację. Misja kończy się porażką, gdy wszyscy uczestnicy zostaną wyeliminowani. Pierwsza wersja używa sesji gościnnych i prywatnych pokoi.

Karty tej samej przeglądarki dołączają kodem pokoju lub przez kartę otwartą przez gospodarza. Gracze korzystający z osobnych urządzeń dołączają przez WebRTC DataChannel. Ręczna wymiana zaproszenia i odpowiedzi przekazuje informacje potrzebne do ustalenia drogi połączenia. [Specyfikacja WebRTC](https://www.w3.org/TR/webrtc/) · [RFC 8445 o ICE](https://www.rfc-editor.org/rfc/rfc8445.html)

## Autorytet meczu i synchronizacja

Kampania i multiplayer korzystają z tego samego kroku symulacji w `simulation.js`. Kampania wywołuje go lokalnie. Gospodarz wywołuje go ze sterowaniem wszystkich graczy w stałym kroku 30 Hz. Gospodarz rozstrzyga ruch, trafienia, amunicję, HP, zatonięcie, AI, zniszczenia przeszkód i zakończenie misji. Klienci otrzymują wyniki i odtwarzają dym, odłamki, cienie oraz LOD lokalnie.

| Komunikat | Zawartość |
| --- | --- |
| `join` i `ready` | Kod pokoju, wersja protokołu, wersja zasad, identyfikator mapy, wersja generatora i hash pliku. Gotowość po zbudowaniu mapy. |
| `input` | Kolejny numer, kierunek jazdy, celowanie, klawisze akcji i stan strzału. Zdarzenia takie jak przełączenie poduszkowca mają identyfikator do deduplikacji. |
| `snapshot` | Numer kroku, ostatnie potwierdzone wejście i stan istotnych jednostek oraz celów. Wstępnie 15 aktualizacji na sekundę. |
| Zdarzenia | Efekty trafień i zniszczeń przekazywane w migawkach. |

Klient natychmiast przewiduje ruch własnego czołgu i koryguje go po potwierdzeniu wejścia. Pozostałe pojazdy interpoluje między migawkami z początkowym buforem około 100 ms. Trafienia i zużycie amunicji są odczytywane ze stanu gospodarza. Przy rosnącej kolejce wysyłki połączenie WebRTC pomija migawki przed dodaniem ich do kolejki.

Mapa jest identyfikowana przez hash SHA-256 uzgodnionych bajtów pliku, wersję generatora i wersję zasad. MVP używa jednej mapy dostarczanej razem z klientem. Własne pliki z [edytora map](edytor-map.md) można dodać po wdrożeniu wspólnej walidacji i uzgodnieniu sposobu dystrybucji. Sesja startuje, gdy wszystkim klientom zgadzają się wersje i potwierdzili gotowość.

## Wdrożenie i odbiór

1. Uruchomić wspólną symulację w dwóch kartach na komputerze. Porównać wyniki ruchu, strzałów, zniszczeń i zatonięcia z kampanią.
2. Sprawdzić wymianę zaproszenia i odpowiedzi WebRTC oraz komunikat po nieudanym połączeniu.
3. Przeprowadzić mecz między dwiema sieciami oraz próbę dla czterech klientów. Sprawdzić opóźnienie 100–180 ms, krótkie zerwanie, niezgodność mapy i obserwację po zatonięciu jednego z graczy.

## Gra przez internet na GitHub Pages

Wybierz **Multiplayer → Połączenie → Przez internet · WebRTC**. Gospodarz wybiera **Utwórz pokój → Wygeneruj zaproszenie** i wysyła skopiowany tekst jednemu graczowi. Gracz wkleja zaproszenie w swoim menu, wybiera **Przygotuj odpowiedź** i odsyła tekst. Gospodarz wkleja odpowiedź i wybiera **Połącz gracza**. Każdy kolejny gracz dostaje własne zaproszenie. Gdy w pokoju jest 2–4 graczy i wszyscy potwierdzili gotowość, gospodarz uruchamia **Strefę zalewu**.

W tym trybie strona działa na GitHub Pages, a mecz prowadzi otwarta karta gospodarza. WebRTC używa publicznego STUN do ustalenia możliwej drogi połączenia. Niektóre sieci wymagają przekaźnika TURN. Zamknięcie karty gospodarza kończy mecz. [Przewodnik WebRTC po połączeniach](https://webrtc.org/getting-started/peer-connections)

# Product Dashboard

[English](README.md)

Panel do przeglądania i dodawania produktów oraz sprawdzania statystyk. Całość działa w Docker Compose z dwiema instancjami API i osobnym procesem do odbierania zdarzeń.

![Statystyki z liczbą produktów, identyfikatorem instancji backendu i czasem pracy](docs/screenshots/statistics.png)

## Kontekst i wkład

Projekt uczelniany z konteneryzacji aplikacji. Wkład autora obejmował panel i API produktów, pamięć podręczną Redis, worker zdarzeń oraz konfigurację Docker Compose i routingu Nginx dla dwóch instancji API.

## Co robi aplikacja

- Wyświetla listę produktów i zapisuje nowe pozycje w PostgreSQL.
- Pokazuje liczbę produktów oraz dane instancji API, która przygotowała statystyki. Redis przechowuje wynik tymczasowo.
- Po zapisaniu produktu unieważnia zapisane statystyki i publikuje zdarzenie `item_created` do kolejki Redis. Osobny worker odbiera zdarzenie i zapisuje je w logu.
- Rozdziela ruch HTTP między dwie instancje backendu za pośrednictwem Nginx. Docker przydziela adresy w osobnych sieciach, a Nginx wyszukuje backendy po nazwach usług.

## Technologie

- **React, React Router i Vite** obsługują interfejs.
- **Node.js i Express** realizują API, a **PostgreSQL** przechowuje produkty.
- **Redis** pełni rolę pamięci podręcznej statystyk i kolejki zdarzeń.
- **Nginx i Docker Compose** łączą frontend, dwie instancje API, worker i usługi danych.

## Uruchomienie lokalne

Potrzebujesz Dockera z Docker Compose. Otwórz PowerShell w katalogu projektu.

```powershell
Copy-Item .env.example .env
Copy-Item secrets/db_user.txt.example secrets/db_user.txt
Copy-Item secrets/db_password.txt.example secrets/db_password.txt
```

Wpisz własne hasło w `secrets/db_password.txt`. Pliki z nazwą użytkownika i hasłem zapisz jako pojedyncze linie w UTF-8 bez BOM z zakończeniami LF. Domyślnie strona jest dostępna na porcie `8080`. Port strony zmienisz ustawieniem `APP_PORT` w `.env`. W sieci Compose Nginx łączy się z API na porcie `3000`.

```powershell
docker compose config --quiet
docker compose up -d --build
docker compose ps
```

Otwórz [http://127.0.0.1:8080](http://127.0.0.1:8080/) lub użyj portu ustawionego w `APP_PORT`. PostgreSQL jest dostępny dla usług w sieci Compose.

## Scenariusz demo

1. Otwórz zakładkę **Products**, dodaj pozycję testową i sprawdź, czy pojawiła się na liście.
2. Otwórz zakładkę **Stats**. Sprawdź liczbę produktów i identyfikator instancji API.
3. W logu workera odszukaj zdarzenie `item_created` dotyczące dodanego produktu.

```powershell
docker compose logs worker
```

## Testy

Uruchom test integracyjny w katalogu projektu z zainstalowanymi Node.js i Docker Compose.

```powershell
node --test test/dashboard.test.mjs
```

Test buduje i uruchamia osobny zestaw Compose na tymczasowym porcie. Sprawdza trwały zapis produktu, unieważnienie bufora, odbiór zdarzenia przez worker oraz działanie na PostgreSQL po zatrzymaniu Redis. Po zakończeniu usuwa testowe kontenery i wolumeny.

## Dodatkowa konfiguracja

Podczas awarii Redis zapis produktów i odczyt statystyk nadal korzystają z PostgreSQL. API loguje nieudaną publikację zdarzenia. Worker przetwarza zdarzenia, które trafiły do kolejki Redis.

- `.env.common` zawiera ustawienia wspólne dla kontenerów. Opcjonalny `.env.local` pozwala je nadpisać. Wzór znajduje się w `.env.local.example`.
- `docker-compose.override.yml` jest ładowany w trybie lokalnym i udostępnia stronę tylko na komputerze z Dockerem. `docker-compose.prod.yml` zawiera osobne ustawienia zasobów i logowania. Użycie pliku produkcyjnego razem z bazowym, bez pliku lokalnego, wymaga osobnego sposobu udostępnienia strony.
- Profil `debug` udostępnia lokalnie Adminer na porcie `8081` i pgAdmin na porcie `5050`. Uruchom go poleceniem `docker compose --profile debug up -d adminer pgadmin`.
- `docker compose down` zatrzymuje usługi i zachowuje dane PostgreSQL oraz Redis w wolumenach.

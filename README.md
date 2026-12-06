# Product Dashboard

[Polski](README.pl.md)

A dashboard for browsing and adding products and viewing statistics. Docker Compose runs two API instances and a separate worker that consumes events.

![Dashboard statistics showing the product count, backend instance, and uptime](docs/screenshots/statistics.png)

## Context and contribution

University coursework project on containerized applications. The author built the product dashboard and API, added the Redis cache and event worker, and configured Docker Compose and Nginx routing for two API instances.

## Features

- Lists products and stores new entries in PostgreSQL.
- Shows the product count and identifies the API instance that generated the statistics. Redis caches the result.
- Invalidates cached statistics after a product is saved and pushes an `item_created` event into a Redis queue. A separate worker consumes and logs the event.
- Routes HTTP traffic across two backend instances through Nginx. Docker assigns addresses on separate networks and Nginx resolves the backend services by name.

## Technology

- **React, React Router, and Vite** power the frontend.
- **Node.js and Express** serve the API. **PostgreSQL** stores products.
- **Redis** acts as both a statistics cache and an event queue.
- **Nginx and Docker Compose** connect the frontend, both API instances, the worker, and the data services.

## Run locally

You need Docker with Docker Compose. Open PowerShell in the project directory.

```powershell
Copy-Item .env.example .env
Copy-Item secrets/db_user.txt.example secrets/db_user.txt
Copy-Item secrets/db_password.txt.example secrets/db_password.txt
```

Set your own password in `secrets/db_password.txt`. Save the database username and password files as single lines in UTF-8 without a BOM and with LF line endings. The site uses port `8080` by default. Set `APP_PORT` in `.env` to change it. Within the Compose network, Nginx connects to the API on port `3000`.

```powershell
docker compose config --quiet
docker compose up -d --build
docker compose ps
```

Open the dashboard at the default address or on the port specified by `APP_PORT`. PostgreSQL is accessible to services on the Compose network. [Open the dashboard](http://127.0.0.1:8080/)

## Demo

1. Open **Products**, add a sample product, and check that it appears in the list.
2. Open **Stats** and check the product count and API instance ID.
3. Look for the product's `item_created` event in the worker logs.

```powershell
docker compose logs worker
```

## Tests

Run the integration test from the project directory with Node.js and Docker Compose.

```powershell
node --test test/dashboard.test.mjs
```

The test builds and starts a separate Compose stack on a temporary port. It verifies product persistence, cache invalidation, delivery of the product event to the worker, and PostgreSQL fallback when Redis is stopped. It removes its containers and data volumes after the run.

## Configuration

During a Redis outage, the API can still save products and calculate statistics in PostgreSQL. It logs failed attempts to publish events. The worker processes events that reach the Redis queue.

- `.env.common` provides shared container settings. An optional `.env.local` can override them. Use `.env.local.example` as a template.
- Docker Compose loads `docker-compose.override.yml` for local runs, exposing the site only on the Docker host. `docker-compose.prod.yml` defines separate resource limits and logging settings. Using the production file with the base file requires a separate way to expose the site.
- The `debug` profile exposes Adminer on port `8081` and pgAdmin on port `5050`. Run `docker compose --profile debug up -d adminer pgadmin` to start them.
- `docker compose down` stops the services and preserves PostgreSQL and Redis data in their volumes.

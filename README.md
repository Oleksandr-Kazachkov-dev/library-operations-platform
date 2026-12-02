# Library Operations Platform

A full-stack demo for browsing an engineering library, reserving and returning books, and following personal activity in real time. The complete workflow runs on a local stack with seeded catalog data.

| Layer | Implementation |
| --- | --- |
| Web | Next.js App Router, React, TypeScript, responsive CSS, streaming activity UI |
| API | NestJS, Swagger/OpenAPI, validated DTOs, scrypt password hashes, JWT |
| Database | PostgreSQL, Prisma migrations, indexed full-text search, transactions, database constraints |
| Background work | Redis, BullMQ, transactional outbox, retries, idempotent event processing |
| Delivery | Docker Compose, GitHub Actions, integration tests against PostgreSQL and Redis |

## Run the demo

Requirements: Docker Compose and OpenSSL.

```bash
git clone https://github.com/Oleksandr-Kazachkov-dev/library-operations-platform.git
cd library-operations-platform
cp .env.example .env
printf '\nJWT_SECRET=%s\n' "$(openssl rand -hex 32)" >> .env
docker compose up --build
```

Open [the dashboard](http://localhost:3000) or [Swagger](http://localhost:4000/docs). The API applies migrations and seeds the catalog at startup. Create a demo account, search for **Accelerate**, reserve its single copy, and return it from **My reservations**. Each action appears in **Activity** after the worker delivers its event.

### Run locally with Node.js

Use Node.js 22+ and create `.env` as shown above. The default credentials and loopback ports in Compose are intended for local demos. Start PostgreSQL and Redis with `docker compose up -d postgres redis`, then run:

```bash
npm ci
npm run db:deploy
npm run db:seed
```

In separate terminals, run `npm run dev:api` and `npm run dev:web`. Run `npm test` with PostgreSQL and Redis available. The integration suite uses a temporary PostgreSQL schema and a unique queue. If services run on different ports, pass `DATABASE_URL` and `REDIS_URL` in the test process environment. Run `npm run build` to compile the API and frontend.

## How reservations stay consistent

- **PostgreSQL owns availability.** A guarded update claims a copy in the same transaction that writes the reservation and outbox event. A partial unique index prevents two active reservations for the same reader and book. Returns use a conditional state transition and restore stock once.
- **The outbox survives an unavailable queue.** The dispatcher looks for committed, undelivered events and enqueues by event ID. The worker retries processing and marks delivery with a guarded update, so repeated processing leaves one activity record.
- **Activity is scoped to the signed-in reader.** The API streams recent delivered events over authenticated SSE. The dashboard reconnects after interruption. The API closes each stream when its JWT expires.
- **Search runs in PostgreSQL.** Queries use parameterized SQL with `websearch_to_tsquery`, indexed through a GIN expression on book title and author.

Starting points: [initial migration](apps/api/prisma/migrations/20261202000000_init/migration.sql), [catalog transactions](apps/api/src/catalog.ts), [dispatcher and SSE](apps/api/src/notifications.ts), [integration test](apps/api/test/flow.test.cjs).

## Portfolio

This demo covers a SQL-first full-stack application, asynchronous work, and realtime updates. The related [RAG backend](https://github.com/Oleksandr-Kazachkov-dev/RAG) covers retrieval, streaming answers, grounding, and evaluation. [NestFull](https://github.com/Oleksandr-Kazachkov-dev/NestFull) is the original NestJS and MongoDB REST API.

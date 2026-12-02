# Library Operations Platform

A full-stack demo for browsing an engineering library, reserving and returning books, and following personal activity in real time. The complete workflow runs on a local stack with seeded catalog data.

| Layer | Implementation |
| --- | --- |
| Web | Next.js App Router, React, TypeScript, responsive CSS, live catalog and activity |
| API | NestJS, Swagger/OpenAPI, validated DTOs, scrypt password hashes, JWT |
| Database | PostgreSQL, Prisma migrations, indexed full-text search, transactions, database constraints |
| Background work | Redis, BullMQ, transactional outbox, retries, idempotent event processing |
| Integrations | Twilio Voice JavaScript SDK, signed TwiML webhooks, Google Calendar API with service-account authorization |
| Real-time transport | Socket.IO for public inventory invalidation, SSE for private account activity |
| Delivery | Docker Compose, GitHub Actions, API integration tests against PostgreSQL and Redis |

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

## Enable provider integrations

The core demo runs with the provider variables blank. When configured, the dashboard displays the corresponding controls. Keep the keys in your local `.env` or deployment secret manager.

### Twilio Voice

1. Create a Voice-capable Twilio API key and a TwiML App. Set the app's Voice Request URL to the public HTTPS address of `POST /api/integrations/twilio/voice`.
2. Fill `TWILIO_ACCOUNT_SID`, `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET`, `TWILIO_AUTH_TOKEN` and `TWILIO_TWIML_APP_SID`. Set `TWILIO_VOICE_WEBHOOK_URL` to the exact URL registered in Twilio.
3. Sign in, select **Call demo desk** and allow microphone access. The browser requests a five-minute Voice token and connects through Twilio. The signed webhook answers with a welcome message and hangs up. The demo plays a recorded-style prompt within Twilio without dialing a phone number.

[Twilio Voice SDK](https://www.twilio.com/docs/voice/sdks/javascript) · [Webhook signature validation](https://www.twilio.com/docs/usage/security)

### Google Calendar

1. Enable the Google Calendar API in a Google Cloud project and create a service account. Share a dedicated calendar with the service-account email and give it permission to change events.
2. Set `GOOGLE_CALENDAR_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL` and `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`. The private key accepts newlines or literal backslash-n sequences.
3. Reserve a book and select **Add to Google Calendar**. It creates an all-day reminder 14 days after reservation in the configured calendar. The event ID is derived from the reservation, so retrying returns the same event. Only the reservation owner can request it. Reminders can be edited or removed from that calendar.

The reminder contains the book title and due date. Readers need access to the shared calendar to open the event link. The app calendar is separate from readers' personal Google accounts.

[Google Calendar Events API](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert)

## How reservations stay consistent

- **PostgreSQL owns availability.** A guarded update claims a copy in the same transaction that writes the reservation and outbox event. A partial unique index prevents two active reservations for the same reader and book. Returns use a conditional state transition and restore stock once.
- **The outbox survives an unavailable queue.** The dispatcher looks for committed, undelivered events and enqueues by event ID. The worker retries processing and marks delivery with a guarded update, so repeated processing leaves one activity record.
- **Inventory updates are public and lightweight.** The worker publishes to Redis, and Socket.IO tells browsers to fetch current catalog data. No reservation or account payload goes onto the socket.
- **Activity is scoped to the signed-in reader.** The API streams recent delivered events over authenticated SSE. The dashboard reconnects after interruption. The API closes each stream when its JWT expires.
- **Search runs in PostgreSQL.** Queries use parameterized SQL with `websearch_to_tsquery`, indexed through a GIN expression on book title and author.

Starting points: [initial migration](apps/api/prisma/migrations/20261202000000_init/migration.sql), [catalog transactions](apps/api/src/catalog.ts), [dispatcher and SSE](apps/api/src/notifications.ts), [Socket.IO gateway](apps/api/src/inventory.gateway.ts), [Twilio](apps/api/src/integrations/twilio-voice.ts), [Google Calendar](apps/api/src/integrations/google-calendar.ts), [API integration tests](apps/api/test).

## Portfolio

This demo covers TypeScript, Node.js, NestJS, React, Next.js, SQL modeling, third-party APIs, asynchronous work, and real-time updates. The related [RAG backend](https://github.com/Oleksandr-Kazachkov-dev/RAG) covers retrieval, streaming answers, grounding, and evaluation. [NestFull](https://github.com/Oleksandr-Kazachkov-dev/NestFull) is the original NestJS and MongoDB REST API.

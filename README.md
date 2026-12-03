# Library Operations Platform

A full-stack demo for browsing an engineering library, reserving and returning books, following personal activity in real time, and trying sandbox payments or recurring library support. The optional Knowledge Assistant answers questions about each reader’s uploaded documents. The complete workflow runs on a local stack with seeded catalog data.

| Layer | Implementation |
| --- | --- |
| Web | Next.js App Router, React, TypeScript, responsive CSS, live catalog and activity |
| API | NestJS, Swagger/OpenAPI, validated DTOs, scrypt password hashes, JWT |
| Database | PostgreSQL, Prisma migrations, indexed full-text search, transactions, database constraints |
| Background work | Redis, BullMQ, transactional outbox, retries, idempotent event processing |
| Integrations | Twilio Voice JavaScript SDK, signed TwiML webhooks, Google Calendar API with service-account authorization |
| Real-time transport | Socket.IO for public inventory invalidation, SSE for private account activity |
| Billing | Stripe Checkout and PayPal Sandbox, one-time payments, subscriptions, verified webhooks, idempotency |
| Applied AI | LangChain, Ollama, Qdrant, MinIO, Neo4j, hybrid retrieval, citations, and offline evaluation |
| Observability | Structured JSON request logs, request IDs, payment webhook outcomes |
| Delivery | Docker Compose, GitHub Actions, API integration tests against PostgreSQL and Redis |

## Reservation demo

![Library dashboard showing a catalog search, a reservation with the live activity event, and the return](docs/library-demo.gif)

The recording uses the seeded catalog and a synthetic account. The [reservation integration tests](apps/api/test/flow.test.cjs) cover the underlying workflow against PostgreSQL and Redis.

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

## Sandbox billing

The library works with the billing variables blank. Configure a provider to show its checkout controls. The one-time amount is fixed at **USD 5** on the server. Monthly amounts come from the recurring price or plan you configure.

| Provider | Required configuration | Webhook |
| --- | --- | --- |
| Stripe | `STRIPE_SECRET_KEY` with an `sk_test_` prefix, `STRIPE_WEBHOOK_SECRET`, and `STRIPE_MONTHLY_PRICE_ID` for monthly checkout | `POST /api/payments/webhooks/stripe` |
| PayPal Sandbox | `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID`, and `PAYPAL_MONTHLY_PLAN_ID` for monthly checkout | `POST /api/payments/webhooks/paypal` |

- Subscribe the Stripe webhook to Checkout Session completion, expiry, and asynchronous payment success/failure, plus `customer.subscription.created`, `.updated`, and `.deleted`. For local testing, Stripe CLI can forward events to the local webhook endpoint.
- Subscribe the PayPal Sandbox webhook to `PAYMENT.CAPTURE.COMPLETED` and the subscription activation, suspension, cancellation, and expiry events. Register a callback your Sandbox app can reach.
- Sign in and open **Support the library**. For a one-time PayPal checkout, approve the order on PayPal and select **Complete approved payment** after returning. Subscriptions update through provider webhooks. The dashboard can cancel active or suspended subscriptions.
- Each checkout uses a per-account idempotency key. A verified webhook records its receipt and applies the payment transition in one PostgreSQL transaction. Duplicate event IDs return successfully without reapplying the change. Payment records and cancellation are scoped to the signed-in account.

[Stripe Checkout API](https://docs.stripe.com/api/checkout/sessions/create) · [Stripe webhook verification](https://docs.stripe.com/webhooks/signature) · [PayPal Orders API](https://developer.paypal.com/api/orders/v2) · [PayPal Subscriptions API](https://developer.paypal.com/api/subscriptions/v1) · [PayPal webhook verification](https://developer.paypal.com/api/webhooks/v1)

## Knowledge Assistant

Enable the local AI stack with the optional Compose overlay. The first run downloads the selected Ollama models. The default models are `gemma3:4b` and `nomic-embed-text`. The app uses PostgreSQL, Redis, MinIO, Qdrant, and Neo4j alongside Ollama.

```bash
docker compose -f compose.yml -f compose.knowledge.yml up --build
```

Sign in and open **Knowledge Assistant**. Upload one or more synthetic PDF, DOCX, Markdown, or TXT files, wait for **Ready**, then ask a question whose answer appears in an uploaded document. The upload limit is 6 MiB per file, the indexing limit is 60,000 extracted characters per document, and PDFs are limited to the first 80 pages. Scanned PDFs require an OCR step outside this demo.

| Stage | Implementation |
| --- | --- |
| Ingest | S3-compatible object storage, PostgreSQL document and chunk metadata, concurrent BullMQ indexing with retries |
| Retrieve | Overlapping parent and child chunks, BM25 keyword search, LangChain embeddings in Qdrant, tenant filtering, English and Ukrainian query expansion, and reciprocal rank fusion |
| Answer | LangChain structured output from local Ollama. Exact quotes are checked against source excerpts and a second model pass evaluates whether the quotes support the draft. Unsupported answers are withheld. |
| Deliver | Authenticated SSE for citations and verified answer text. Neo4j can add related document suggestions based on shared topics. Verification completes before answer text is sent. |
| Evaluate | The offline fixture checks grounded rate, citation coverage, answer token coverage, refusal behavior, and document isolation. Run it with PostgreSQL and Redis available using `npm run eval:knowledge -w @library/api`. |

For a Node.js run, enable `KNOWLEDGE_ENABLED=true` and point the `OLLAMA_*` and `KNOWLEDGE_*` variables to accessible services. Create the private S3 bucket before uploading and grant the API permission for object reads and writes. Set the Neo4j URL and password to enable graph suggestions. Use a fresh Qdrant collection name when changing the embedding model or vector dimensions.

[LangChain ChatOllama](https://docs.langchain.com/oss/javascript/integrations/chat/ollama) · [LangChain Ollama embeddings](https://docs.langchain.com/oss/javascript/integrations/embeddings/ollama) · [Qdrant query API](https://api.qdrant.tech/api-reference/search/query-points)

## API modules

| Module | Responsibility |
| --- | --- |
| [Accounts](apps/api/src/accounts) | Registration, login, JWT guard and account persistence |
| [Catalog](apps/api/src/catalog) and [Reservations](apps/api/src/reservations) | Indexed catalog search and transactional reservation commands |
| [Notifications](apps/api/src/notifications) and [Inventory](apps/api/src/inventory) | BullMQ dispatch and delivery, personal SSE feed, public WebSocket invalidation |
| [Integrations](apps/api/src/integrations) | Google Calendar and Twilio Voice submodules |
| [Knowledge](apps/api/src/knowledge) | Document ingestion, tenant-scoped retrieval, answer verification, and SSE |
| [Payments](apps/api/src/payments) | Checkout controllers, billing service, PostgreSQL repository, Stripe and PayPal adapters |
| [Health](apps/api/src/health), [Database](apps/api/src/database), [Logging](apps/api/src/logging) | Health check, Prisma lifecycle, and structured HTTP logs |

HTTP requests get an `X-Request-Id` and a JSON log with the method, route template, response status, and duration. Billing webhooks log provider, event type, and outcome. Logs omit request bodies, query strings, and credentials.

## How reservations stay consistent

- **PostgreSQL owns availability.** A guarded update claims a copy in the same transaction that writes the reservation and outbox event. A partial unique index prevents two active reservations for the same reader and book. Returns use a conditional state transition and restore stock once.
- **The outbox survives an unavailable queue.** The dispatcher looks for committed, undelivered events and enqueues by event ID. The worker retries processing and marks delivery with a guarded update, so repeated processing leaves one activity record.
- **Inventory updates are public and lightweight.** The worker publishes to Redis, and Socket.IO tells browsers to fetch current catalog data. No reservation or account payload goes onto the socket.
- **Activity is scoped to the signed-in reader.** The API streams recent delivered events over authenticated SSE. The dashboard reconnects after interruption. The API closes each stream when its JWT expires.
- **Search runs in PostgreSQL.** Queries use parameterized SQL with `websearch_to_tsquery`, indexed through a GIN expression on book title and author.

Starting points: [initial migration](apps/api/prisma/migrations/20261202000000_init/migration.sql), [reservation transactions](apps/api/src/reservations/reservations.repository.ts), [dispatcher and SSE](apps/api/src/notifications), [Socket.IO gateway](apps/api/src/inventory), [Twilio](apps/api/src/integrations/twilio-voice), [Google Calendar](apps/api/src/integrations/google-calendar), [billing](apps/api/src/payments), [API integration tests](apps/api/test).

## Standalone projects

[Integrations Lab](projects/integrations-lab) is a separately runnable NestJS and Vue console for delegated Gmail metadata, HubSpot and Odoo contact comparison, Firebase token verification, Agora viewing, and launch-monitor CSV analysis. It includes a fixture mode and a Kubernetes deployment example.

## Portfolio evidence

| CV area | Where to see it |
| --- | --- |
| TypeScript, Node.js, NestJS, React, Next.js, PostgreSQL, Prisma and Swagger | [API modules](#api-modules), [catalog](apps/api/src/catalog), and [dashboard](apps/web/app) |
| Redis, BullMQ, WebSockets, Socket.IO, SSE, idempotency, retries and transaction boundaries | [Reservations](apps/api/src/reservations), [notifications](apps/api/src/notifications), [inventory](apps/api/src/inventory), and [billing](apps/api/src/payments) |
| Stripe, PayPal, Twilio Voice and Google Calendar | The [billing](#sandbox-billing) and [provider](#enable-provider-integrations) demos |
| LangChain, Ollama, Qdrant, BM25, Neo4j, S3-compatible storage, grounding and evaluation | The [Knowledge Assistant](#knowledge-assistant) and the separate [RAG repository](https://github.com/Oleksandr-Kazachkov-dev/RAG) |
| Docker, Compose, automated testing and CI | [Dockerfile](Dockerfile), [Compose](compose.yml), [integration tests](apps/api/test), and [GitHub Actions](.github/workflows/ci.yml) |
| MongoDB and JWT API sample | [NestFull](https://github.com/Oleksandr-Kazachkov-dev/NestFull) |

The [Integrations Lab](projects/integrations-lab) adds a runnable example for Gmail delegation, HubSpot, Odoo, Firebase, Agora, normalized launch-monitor data, Vue.js, Kubernetes, and GitLab CI. The [engineering profile](https://github.com/Oleksandr-Kazachkov-dev#core-skills) describes the related commercial experience and AWS deployment tooling.

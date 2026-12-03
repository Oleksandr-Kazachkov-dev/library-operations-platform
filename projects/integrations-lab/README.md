# Integrations Lab

A standalone NestJS and Vue application for reviewing operational data across providers. Demo mode uses synthetic data and starts without accounts, cloud credentials, or databases.

## Run locally

Requires Node.js 22.12 or later.

```bash
cd projects/integrations-lab
npm ci
npm test
npm start
```

Open [localhost:4100](http://localhost:4100). Try the inbox, compare contacts, request a demo Agora session, verify the sample identity, or summarize the provided shot data.

## Connect a provider

Copy `.env.example` to `.env` and set `LAB_LIVE_MODE=true`. Set `LAB_OPERATOR_KEY` to a secret of at least 24 characters and enter it in the console after starting the app. In live mode the backend reads only the mailbox, CRM accounts, and Agora channel configured on the server. Keep live deployments behind trusted access and serve the browser over HTTPS.

| Module | What the application does | Configuration |
| --- | --- | --- |
| [Workspace](src/workspace) | Lists Gmail inbox subject, sender, date, and thread ID through a delegated Workspace mailbox. Access uses the Gmail metadata scope. | `GMAIL_SERVICE_ACCOUNT_EMAIL`, `GMAIL_SERVICE_ACCOUNT_PRIVATE_KEY`, `GMAIL_DELEGATED_MAILBOX`. A Workspace admin must grant the service account domain-wide delegation for the metadata scope. |
| [CRM](src/crm) | Reads the first 25 HubSpot contacts and Odoo partners and compares the sets by normalized email. | `HUBSPOT_ACCESS_TOKEN` with Contacts read access, `ODOO_BASE_URL`, `ODOO_API_KEY`, and `ODOO_DATABASE` when needed. The Odoo adapter uses JSON-2. |
| [Identity](src/identity) | Verifies a Firebase ID token with Firebase Admin and returns its UID and sign-in provider. | `FIREBASE_PROJECT_ID` and an ID token issued by that Firebase project. |
| [Streaming](src/streaming) | Issues an Agora viewer ticket for a fixed channel and subscribes the browser to the media published in that channel. | `AGORA_APP_ID`, `AGORA_APP_CERTIFICATE`, `AGORA_CHANNEL`. A publisher must already be broadcasting. |
| [Shots](src/shots) | Summarizes a normalized CSV of launch-monitor measurements with counts and averages. | Use the headers `carry_m,ball_speed_mps`. Convert vendor exports to these units before pasting. |

The CRM comparison and inbox are read-only. The shot importer processes the supplied CSV in memory. All example addresses and shots are synthetic.

[Gmail delegation](https://developers.google.com/workspace/gmail/api/guides/delegate_settings) · [HubSpot contacts](https://developers.hubspot.com/docs/api-reference/crm-contacts-v3/guide) · [Odoo JSON-2](https://www.odoo.com/documentation/19.0/developer/reference/external_api.html) · [Firebase token verification](https://firebase.google.com/docs/auth/admin/verify-id-tokens) · [Agora token server](https://docs.agora.io/en/realtime-media/rtc/build/authenticate-users/deploy-token-server)

## Build and deployment

`npm test` type-checks and builds both the NestJS API and Vue UI, then checks the HTTP demo, live-mode access control, Agora token signing, and CRM adapters. The project includes a standalone GitLab CI configuration and runs in the parent repository’s GitHub Actions.

```bash
docker build -t integrations-lab:local .
docker run --rm -p 127.0.0.1:4100:4100 integrations-lab:local
```

For a local Kubernetes cluster, load the built image into the cluster, apply [deploy/kubernetes.yaml](deploy/kubernetes.yaml), and use `kubectl port-forward service/integrations-lab 4100:4100`. The manifest deploys the fixture mode with health probes and resource limits.

The parent [Library Operations Platform](../../README.md) contains the billing, Twilio Voice, Google Calendar, and LangChain scenarios.

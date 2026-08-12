# Microservices Assignment — User / Notification / API Gateway

A small event-driven microservices system:

- **`api-gateway`** — the only public entrypoint. Handles JWT auth, rate
  limiting, and routes requests to the two internal services.
- **`user-service`** — owns user accounts (register/login/profile),
  publishes domain events on every change.
- **`notification-service`** — reacts to user events and sends
  notifications; exposes read-only notification history.
- **NATS (JetStream)** — the message broker connecting `user-service` and
  `notification-service`. This is the **only** channel between those two
  services — no REST, no WebSockets between them, per the assignment spec.

Full write-up: [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) (with
diagrams) · [`docs/API_DOCS.md`](./docs/API_DOCS.md) ·
[`docs/EVENT_CONTRACT.md`](./docs/EVENT_CONTRACT.md).

## Tech stack

Node.js 20 + Express, `nats.js` (JetStream) for messaging, JWT for gateway
auth, bcrypt for password hashing, Docker Compose for orchestration.

## Prerequisites

- Docker + Docker Compose (recommended path), **or**
- Node.js 20+ and a local NATS server, if you'd rather run things without
  Docker.
- `openssl` (only needed once, to generate local dev TLS certs for NATS).

## Quick start (Docker Compose)

```bash
# 1. From the repo root, generate local TLS certs for NATS (dev only)
chmod +x nats/generate-certs.sh
./nats/generate-certs.sh

# 2. Copy env templates and adjust secrets if you want (defaults work locally)
cp user-service/.env.example user-service/.env
cp notification-service/.env.example notification-service/.env
cp api-gateway/.env.example api-gateway/.env

# IMPORTANT: EVENT_SIGNING_SECRET must be identical in user-service/.env and
# notification-service/.env. JWT_SECRET must be identical in user-service/.env
# and api-gateway/.env. INTERNAL_SERVICE_SECRET must be identical across all
# three .env files. The provided defaults already match across the example
# files — just make sure you keep them consistent if you change them.

# 3. Bring everything up
docker compose up --build
```

Services will be available at:
- API Gateway: `http://localhost:8080`
- user-service (internal, but port-mapped for debugging): `http://localhost:4001`
- notification-service (internal, debugging only): `http://localhost:4002`
- NATS monitoring: `http://localhost:8222`

## Try it

```bash
# Register a user (triggers events.user.created -> welcome notification)
curl -s -X POST http://localhost:8080/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Ada Lovelace","email":"ada@example.com","password":"correct-horse-battery"}' | tee /tmp/register.json

USER_ID=$(jq -r '.user.id' /tmp/register.json)
TOKEN=$(jq -r '.token' /tmp/register.json)

# Fetch the profile (protected route)
curl -s http://localhost:8080/api/users/$USER_ID \
  -H "Authorization: Bearer $TOKEN"

# Give the async pipeline a moment, then check notification history
sleep 1
curl -s http://localhost:8080/api/notifications/$USER_ID \
  -H "Authorization: Bearer $TOKEN"
```

You should see the welcome notification recorded — proving the event made
it `user-service -> NATS JetStream -> notification-service` without any
direct REST/WebSocket call between those two services.

## Running without Docker (local Node processes)

1. Install and run NATS with JetStream + the same TLS/auth config:
   ```bash
   ./nats/generate-certs.sh
   nats-server -c nats/nats-server.conf
   ```
   (requires `nats-server` installed locally, or run just the `nats`
   container from `docker-compose.yml` and point the services at
   `nats://localhost:4222`.)
2. In three terminals:
   ```bash
   cd user-service && cp .env.example .env && npm install && npm run dev
   cd notification-service && cp .env.example .env && npm install && npm run dev
   cd api-gateway && cp .env.example .env && npm install && npm run dev
   ```

## Configuration

Every service reads all configuration from environment variables — see
each service's `.env.example` for the full list. Nothing sensitive is
hard-coded or committed (`.env` is git-ignored).

## Design notes / what to look at first

- [`nats/nats-server.conf`](./nats/nats-server.conf) — TLS + least-privilege
  per-service auth + JetStream persistence config.
- [`user-service/src/events/publisher.js`](./user-service/src/events/publisher.js) —
  reliable, ack'd, retried, de-duplicated event publishing.
- [`notification-service/src/events/subscriber.js`](./notification-service/src/events/subscriber.js) —
  durable, explicit-ack consumer with signature verification and idempotent
  processing.
- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) — diagrams + the
  reasoning behind each design choice.

## Known simplifications (called out intentionally)

This is a scoped assignment, so a few things are deliberately simplified
and noted here rather than hidden:

- User/notification data is stored **in-memory** (`Map`), not a real
  database — swapped out behind a small repository-style interface
  (`userStore.js` / `notificationStore.js`) so it's a drop-in replacement
  for Postgres/Mongo without touching controllers or event logic.
- The NATS TLS setup uses a **self-signed local CA** generated by
  `nats/generate-certs.sh` — fine for local/dev; production would use a
  real CA-issued cert and enable full mutual TLS (`verify: true` +
  client certs).
- "Sending" a notification is mocked (logs + stores a record) rather than
  calling a real provider like SES/SendGrid — isolated entirely inside
  `notification-service/src/services/notifier.js` for an easy swap.

# Architecture

## System overview

```mermaid
flowchart LR
    subgraph Public["Public internet"]
        Client["Client app / browser"]
    end

    subgraph Edge["API Gateway (public entrypoint)"]
        GW["api-gateway :8080\n- JWT issuance & verification\n- Rate limiting\n- Request validation at edge\n- Routes to internal services"]
    end

    subgraph Private["Private network (not internet-reachable)"]
        US["user-service :4001\n- Owns user data\n- Registers/authenticates users\n- Publishes domain events"]
        NS["notification-service :4002\n- Durable NATS consumer\n- Sends notifications\n- Exposes notification history"]
        NATS[("NATS JetStream broker\nTLS + per-service auth\nUSER_EVENTS stream")]
    end

    Client -- "HTTPS + JWT" --> GW
    GW -- "REST + x-internal-secret" --> US
    GW -- "REST + x-internal-secret" --> NS
    US -- "publish events.user.*\n(TLS, authenticated, ack'd)" --> NATS
    NATS -- "durable pull consumer\n(explicit ack / nak)" --> NS
```

## Why this shape

- **API Gateway is the only public-facing component.** `user-service` and
  `notification-service` sit on a private network and additionally reject
  any request that doesn't carry a shared internal secret — so even a
  network misconfiguration doesn't expose them directly.
- **`user-service` and `notification-service` never call each other.**
  They only communicate through NATS JetStream, satisfying the "no REST /
  no WebSockets between services" requirement while staying reliable and
  asynchronous. See [`EVENT_CONTRACT.md`](./EVENT_CONTRACT.md) for the full
  message contract.
- **The gateway *does* use REST to reach the two services** — that's
  explicitly allowed by the assignment (the constraint is only on the
  User↔Notification link) and is the simplest, most observable way for an
  edge component to do synchronous request/response work like "log in" or
  "fetch my notification history".

## Registration flow (sequence)

```mermaid
sequenceDiagram
    participant C as Client
    participant GW as API Gateway
    participant US as user-service
    participant N as NATS JetStream
    participant NS as notification-service

    C->>GW: POST /api/auth/register {name,email,password}
    GW->>US: POST /users/register (+ x-internal-secret)
    US->>US: hash password, create user
    US->>N: publish events.user.created (signed, msgID=eventId)
    N-->>US: JetStream ACK (durably stored)
    US-->>GW: 201 {user, jwt}
    GW-->>C: 201 {user, jwt}

    N->>NS: deliver events.user.created (durable consumer)
    NS->>NS: verify HMAC signature
    NS->>NS: check eventId not already processed (idempotency)
    NS->>NS: send welcome notification
    NS->>N: ack()
```

If `notification-service` is down or crashes mid-processing, JetStream
retains the message and redelivers it once the consumer reconnects — the
registration request to the client is never blocked or failed because of
this async side effect.

## Security layers

| Layer                     | Mechanism                                                            |
|-----------------------------|-------------------------------------------------------------------------|
| Client → Gateway            | HTTPS (terminate TLS at your load balancer/ingress in production); JWT bearer tokens for protected endpoints |
| Gateway → services          | Private network + shared `x-internal-secret` header                     |
| Gateway auth endpoints      | Tight rate limiting (20 req / 15 min) to slow brute force                |
| Passwords                    | `bcrypt` hashing, never stored or logged in plaintext                    |
| user-service ↔ NATS         | TLS + per-service username/password, publish permission scoped to `events.user.>` only |
| notification-service ↔ NATS | TLS + per-service username/password, subscribe scoped to `events.user.>`, publish scoped to `events.notification.>` |
| Event payloads               | HMAC-SHA256 signature, verified before any message is acted on           |
| All services                 | `helmet` HTTP headers, strict JSON body size limits, input validation via `express-validator` |
| Config/secrets                | 100% environment variables, `.env` files git-ignored, `.env.example` documents required keys |

## Reliability & scalability

- **Durability**: JetStream persists events to disk (`USER_EVENTS` stream),
  so a broker restart or a notification-service outage does not lose events.
- **At-least-once delivery** with **explicit ack/nak** and a `max_deliver`
  cap protects against poison messages looping forever while still retrying
  transient failures.
- **Idempotent consumer**: every event carries a unique `eventId`; the
  consumer records processed IDs so redelivery after a crash can never
  double-send a notification.
- **Horizontal scaling**: `api-gateway`, `user-service`, and
  `notification-service` are all stateless HTTP processes — run N replicas
  behind a load balancer. Multiple `notification-service` instances can
  share the same durable consumer name to form a competing-consumers group,
  so JetStream load-balances event processing across them automatically.
- **Backpressure/retries**: the JetStream publish call blocks for broker
  ack (with retry+backoff), so `user-service` never silently drops an event
  under broker pressure — it surfaces the failure instead of hiding it.

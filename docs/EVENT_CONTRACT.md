# Event Contract (NATS JetStream)

Services never call each other directly. They only agree on a contract:
**subject names + JSON payload shape**. This keeps them independently
deployable and loosely coupled.

## Stream

| Stream       | Subjects captured   | Storage | Retention                     |
|--------------|----------------------|---------|--------------------------------|
| `USER_EVENTS` | `events.user.>`      | File    | Limits-based, 7 days / 1M msgs |

## Subjects published by `user-service`

| Subject                | When                        | Payload                                                       |
|-------------------------|------------------------------|-----------------------------------------------------------------|
| `events.user.created`   | After a user registers       | `{ eventId, userId, name, email, occurredAt, signature }`      |
| `events.user.updated`   | After a user profile update   | `{ eventId, userId, changes, occurredAt, signature }`           |
| `events.user.deleted`   | After a user is deleted       | `{ eventId, userId, occurredAt, signature }`                    |

## Message integrity

Every payload includes an HMAC-SHA256 `signature` computed over the message
body using a shared secret (`EVENT_SIGNING_SECRET`, env-only, never
committed). The consumer verifies this signature before processing —
so even though the NATS transport is already TLS + authenticated, a message
that fails signature verification is rejected and NAK'd rather than acted on.
This gives defense-in-depth: transport security *and* message-level
integrity/authenticity.

## Delivery semantics

- Publisher uses **JetStream `publish` with acknowledgement** — it waits for
  the broker to confirm the message was persisted before considering the
  event "sent". If the broker is unreachable, the publish is retried with
  backoff, and the caller only gets a success response after the event is
  durably stored (or fails loudly instead of silently dropping it).
- Consumer uses a **durable, explicit-ack pull consumer**
  (`notification-service-durable`). A message is only removed from the
  stream's pending list when the consumer explicitly `ack()`s it. On
  processing failure, the consumer `nak()`s the message so JetStream
  redelivers it (with a max-deliver limit + a dead-letter subject for
  poison messages).
- This gives **at-least-once delivery**: a crash between "process" and "ack"
  results in redelivery, never silent loss. Notification handling is written
  to be idempotent (keyed by `eventId`) to make redelivery safe.

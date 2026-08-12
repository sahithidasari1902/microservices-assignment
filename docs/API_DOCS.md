# API Documentation

Base URL (local): `http://localhost:8080/api`

All requests/responses are JSON. Protected endpoints require:
`Authorization: Bearer <jwt>`

---

## POST /auth/register

Create a new user account. Publishes `events.user.created` internally.

**Body**
```json
{ "name": "Ada Lovelace", "email": "ada@example.com", "password": "correct-horse-battery" }
```

**201 Created**
```json
{
  "user": { "id": "uuid", "name": "Ada Lovelace", "email": "ada@example.com", "createdAt": "...", "updatedAt": "..." },
  "token": "<jwt>"
}
```

**Errors**: `400` validation failed · `409` email already registered

---

## POST /auth/login

**Body**
```json
{ "email": "ada@example.com", "password": "correct-horse-battery" }
```

**200 OK** — same shape as register's response.

**Errors**: `401` invalid credentials

---

## GET /users/:id  🔒

Fetch a user's public profile.

**200 OK**
```json
{ "user": { "id": "uuid", "name": "Ada Lovelace", "email": "ada@example.com", "createdAt": "...", "updatedAt": "..." } }
```

**Errors**: `401` missing/invalid token · `404` not found

---

## PATCH /users/:id  🔒

Update mutable profile fields. Publishes `events.user.updated` internally.

**Body**
```json
{ "name": "Ada K. Lovelace" }
```

**200 OK** — updated user object.

---

## DELETE /users/:id  🔒

Deletes the user. Publishes `events.user.deleted` internally.

**204 No Content**

---

## GET /notifications/:userId  🔒

Returns the notification history recorded by `notification-service` for a
user (populated asynchronously as events are consumed from NATS).

**200 OK**
```json
{
  "userId": "uuid",
  "notifications": [
    { "type": "welcome", "channel": "email", "template": "welcome", "to": "ada@example.com", "sentAt": "..." }
  ]
}
```

---

## GET /health

Unauthenticated liveness check, available on every service
(`api-gateway`, `user-service`, `notification-service`) at `/health`.

```json
{ "status": "ok", "service": "api-gateway" }
```

---

## Error shape

All errors follow:
```json
{ "error": "human readable message", "details": [ /* optional, validation errors */ ] }
```

## Rate limits

| Scope                    | Limit                  |
|----------------------------|---------------------------|
| `/api/auth/*`               | 20 requests / 15 minutes / IP |
| `/api/*` (all other routes)  | 120 requests / minute / IP     |

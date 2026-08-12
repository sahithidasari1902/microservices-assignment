const { connect, StringCodec, credsAuthenticator } = require("nats");
const crypto = require("crypto");
const fs = require("fs");
const { randomUUID } = require("crypto");
const config = require("../config");
const logger = require("../utils/logger");

const sc = StringCodec();

let natsConnection = null;
let jetStreamClient = null;

/**
 * Connects to NATS with TLS + username/password auth and ensures the
 * USER_EVENTS stream exists (idempotent - safe to call on every boot).
 */
async function initPublisher() {
  const tlsOptions = config.nats.caFile && fs.existsSync(config.nats.caFile)
    ? { caFile: config.nats.caFile }
    : undefined;

  natsConnection = await connect({
    servers: config.nats.servers,
    user: config.nats.user,
    pass: config.nats.password,
    tls: tlsOptions,
    reconnect: true,
    maxReconnectAttempts: -1, // retry forever - reliability requirement
    reconnectTimeWait: 1000,
    name: "user-service",
  });

  logger.info({ servers: config.nats.servers }, "Connected to NATS");

  jetStreamClient = natsConnection.jetstream();
  const jsm = await natsConnection.jetstreamManager();

  try {
    await jsm.streams.info("USER_EVENTS");
  } catch {
    await jsm.streams.add({
      name: "USER_EVENTS",
      subjects: ["events.user.>"],
      retention: "limits",
      max_age: 7 * 24 * 60 * 60 * 1_000_000_000, // 7 days in ns
      max_msgs: 1_000_000,
      storage: "file",
      discard: "old",
      duplicate_window: 2 * 60 * 1_000_000_000, // 2 min dedupe window
    });
    logger.info("Created JetStream stream USER_EVENTS");
  }

  (async () => {
    for await (const status of natsConnection.status()) {
      logger.warn({ status }, "NATS connection status change");
    }
  })().catch(() => {});
}

function signPayload(payloadWithoutSignature) {
  const hmac = crypto.createHmac("sha256", config.eventSigningSecret);
  hmac.update(JSON.stringify(payloadWithoutSignature));
  return hmac.digest("hex");
}

/**
 * Publishes a domain event durably. Waits for JetStream ack from the broker
 * before resolving, and uses a Nats-Msg-Id (eventId) for broker-side
 * de-duplication, so retried publishes after a network blip can't create
 * duplicate events downstream.
 */
async function publishEvent(subject, data) {
  if (!jetStreamClient) throw new Error("Publisher not initialized");

  const eventId = randomUUID();
  const base = { eventId, occurredAt: new Date().toISOString(), ...data };
  const signature = signPayload(base);
  const payload = { ...base, signature };

  const MAX_ATTEMPTS = 5;
  let lastErr;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const ack = await jetStreamClient.publish(subject, sc.encode(JSON.stringify(payload)), {
        msgID: eventId,
        timeout: 5000,
      });
      logger.info({ subject, eventId, seq: ack.seq }, "Event published and durably persisted");
      return { eventId, seq: ack.seq };
    } catch (err) {
      lastErr = err;
      logger.warn({ subject, eventId, attempt, err: err.message }, "Publish attempt failed, retrying");
      await new Promise((r) => setTimeout(r, attempt * 250));
    }
  }
  logger.error({ subject, eventId, err: lastErr.message }, "Event publish failed after retries");
  throw lastErr;
}

async function closePublisher() {
  if (natsConnection) {
    await natsConnection.drain();
  }
}

module.exports = { initPublisher, publishEvent, closePublisher };

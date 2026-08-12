const { connect, StringCodec, AckPolicy, DeliverPolicy } = require("nats");
const crypto = require("crypto");
const fs = require("fs");
const config = require("../config");
const logger = require("../utils/logger");
const notificationStore = require("../models/notificationStore");
const notifier = require("../services/notifier");

const sc = StringCodec();
let natsConnection = null;

function verifySignature(payload) {
  const { signature, ...rest } = payload;
  const hmac = crypto.createHmac("sha256", config.eventSigningSecret);
  hmac.update(JSON.stringify(rest));
  const expected = hmac.digest("hex");
  return signature && crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

async function handleMessage(subject, payload) {
  const { eventId, userId } = payload;

  if (notificationStore.alreadyProcessed(eventId)) {
    logger.info({ eventId, subject }, "Duplicate delivery detected, skipping (idempotent)");
    return;
  }

  if (!verifySignature(payload)) {
    logger.error({ eventId, subject }, "Signature verification FAILED - dropping message, will not process");
    // We ack it anyway: a message that's cryptographically invalid will
    // never become valid on redelivery, so retrying is pointless. It's
    // logged loudly for alerting/investigation instead.
    return;
  }

  switch (subject) {
    case "events.user.created": {
      const result = await notifier.sendWelcomeEmail(payload);
      notificationStore.record(eventId, userId, { type: "welcome", ...result });
      break;
    }
    case "events.user.updated": {
      const result = await notifier.sendProfileUpdatedNotice(payload);
      notificationStore.record(eventId, userId, { type: "profile-updated", ...result });
      break;
    }
    case "events.user.deleted": {
      logger.info({ userId }, "User deleted - no outbound notification needed");
      notificationStore.record(eventId, userId, { type: "account-deleted", sentAt: new Date().toISOString() });
      break;
    }
    default:
      logger.warn({ subject }, "Received event on unhandled subject");
  }
}

async function initSubscriber() {
  const tlsOptions = config.nats.caFile && fs.existsSync(config.nats.caFile)
    ? { caFile: config.nats.caFile }
    : undefined;

  natsConnection = await connect({
    servers: config.nats.servers,
    user: config.nats.user,
    pass: config.nats.password,
    tls: tlsOptions,
    reconnect: true,
    maxReconnectAttempts: -1,
    reconnectTimeWait: 1000,
    name: "notification-service",
  });

  logger.info({ servers: config.nats.servers }, "Connected to NATS");

  const jsm = await natsConnection.jetstreamManager();
  const js = natsConnection.jetstream();

  // Durable consumer: survives service restarts. Explicit ack: a message
  // only leaves the pending set once we've actually finished processing it.
  //
  // The USER_EVENTS stream is owned/created by user-service. Since services
  // start independently (and can restart independently) we don't assume
  // any particular startup order - we retry with backoff until the stream
  // exists rather than crashing if notification-service happens to come up
  // first. This is what makes the two services genuinely decoupled instead
  // of secretly depending on boot order.
  const MAX_ATTEMPTS = 15;
  let lastErr;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      await jsm.streams.info("USER_EVENTS");
      lastErr = null;
      break;
    } catch (err) {
      lastErr = err;
      logger.warn({ attempt, err: err.message }, "USER_EVENTS stream not available yet, retrying");
      await new Promise((r) => setTimeout(r, Math.min(1000 * attempt, 5000)));
    }
  }
  if (lastErr) {
    throw new Error(`USER_EVENTS stream never became available: ${lastErr.message}`);
  }

  await jsm.consumers.add("USER_EVENTS", {
    durable_name: config.jetstream.durableName,
    ack_policy: AckPolicy.Explicit,
    deliver_policy: DeliverPolicy.All,
    max_deliver: config.jetstream.maxDeliver,
    filter_subject: "events.user.>",
    ack_wait: 30 * 1_000_000_000, // 30s in ns before JetStream considers it unacked and redelivers
  }).catch(async (err) => {
    // consumer may already exist from a previous boot - that's fine
    logger.info({ err: err.message }, "Consumer add skipped (likely already exists)");
  });

  const consumer = await js.consumers.get("USER_EVENTS", config.jetstream.durableName);

  (async () => {
    const messages = await consumer.consume();
    for await (const msg of messages) {
      const subject = msg.subject;
      try {
        const payload = JSON.parse(sc.decode(msg.data));
        await handleMessage(subject, payload);
        msg.ack();
      } catch (err) {
        logger.error({ subject, err: err.message, deliveryCount: msg.info.deliveryCount }, "Failed to process message, will retry (nak)");
        // Negative-ack -> JetStream redelivers (subject to max_deliver above,
        // after which it stops trying and it'd land in a dead-letter flow
        // in a production setup, e.g. via a configured `max_deliver` +
        // a monitored advisory subject).
        msg.nak();
      }
    }
  })().catch((err) => logger.error({ err }, "Consume loop terminated unexpectedly"));

  logger.info("JetStream durable consumer running");
}

async function closeSubscriber() {
  if (natsConnection) {
    await natsConnection.drain();
  }
}

module.exports = { initSubscriber, closeSubscriber };

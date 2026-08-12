require("dotenv").config();

function required(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required environment variable: ${name}`);
  return v;
}

module.exports = {
  port: parseInt(process.env.PORT || "4002", 10),
  nodeEnv: process.env.NODE_ENV || "development",

  nats: {
    servers: (process.env.NATS_SERVERS || "nats://localhost:4222").split(","),
    user: required("NATS_USER"),
    password: required("NATS_PASSWORD"),
    caFile: process.env.NATS_CA_FILE,
  },

  eventSigningSecret: required("EVENT_SIGNING_SECRET"),
  internalServiceSecret: required("INTERNAL_SERVICE_SECRET"),

  jetstream: {
    durableName: process.env.JETSTREAM_DURABLE_NAME || "notification-service-durable",
    maxDeliver: parseInt(process.env.JETSTREAM_MAX_DELIVER || "5", 10),
  },
};

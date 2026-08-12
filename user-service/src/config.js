require("dotenv").config();

function required(name, fallback = undefined) {
  const value = process.env[name] ?? fallback;
  if (value === undefined) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

module.exports = {
  port: parseInt(process.env.PORT || "4001", 10),
  nodeEnv: process.env.NODE_ENV || "development",

  nats: {
    servers: (process.env.NATS_SERVERS || "nats://localhost:4222").split(","),
    user: required("NATS_USER"),
    password: required("NATS_PASSWORD"),
    caFile: process.env.NATS_CA_FILE,
  },

  eventSigningSecret: required("EVENT_SIGNING_SECRET"),
  internalServiceSecret: required("INTERNAL_SERVICE_SECRET"),
  jwtSecret: required("JWT_SECRET"),
  bcryptSaltRounds: parseInt(process.env.BCRYPT_SALT_ROUNDS || "12", 10),
};

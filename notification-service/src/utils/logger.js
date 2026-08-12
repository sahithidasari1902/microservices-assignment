const pino = require("pino");

module.exports = pino({
  name: "notification-service",
  level: process.env.LOG_LEVEL || "info",
});

const pino = require("pino");

module.exports = pino({
  name: "api-gateway",
  level: process.env.LOG_LEVEL || "info",
});

const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const pinoHttp = require("pino-http");

const config = require("./config");
const logger = require("./utils/logger");
const verifyInternal = require("./middleware/verifyInternal");
const userRoutes = require("./routes/userRoutes");
const { initPublisher, closePublisher } = require("./events/publisher");

async function main() {
  await initPublisher();

  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(express.json({ limit: "20kb" }));
  app.use(pinoHttp({ logger }));

  // Health check is intentionally public (used by docker-compose / orchestrator)
  app.get("/health", (req, res) => res.json({ status: "ok", service: "user-service" }));

  const limiter = rateLimit({ windowMs: 60 * 1000, max: 100, standardHeaders: true, legacyHeaders: false });
  app.use(limiter);

  // Everything below requires the caller to be the trusted API gateway.
  app.use("/users", verifyInternal, userRoutes);

  app.use((req, res) => res.status(404).json({ error: "Not found" }));

  // Centralized error handler - never leak stack traces to clients.
  app.use((err, req, res, next) => {
    logger.error({ err }, "Unhandled error");
    res.status(err.status || 500).json({ error: "Internal server error" });
  });

  const server = app.listen(config.port, () => {
    logger.info(`user-service listening on port ${config.port}`);
  });

  const shutdown = async (signal) => {
    logger.info({ signal }, "Shutting down user-service");
    server.close();
    await closePublisher();
    process.exit(0);
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((err) => {
  logger.error({ err }, "Failed to start user-service");
  process.exit(1);
});

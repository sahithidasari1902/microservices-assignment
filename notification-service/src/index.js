const express = require("express");
const helmet = require("helmet");
const pinoHttp = require("pino-http");

const config = require("./config");
const logger = require("./utils/logger");
const verifyInternal = require("./middleware/verifyInternal");
const notificationRoutes = require("./routes/notificationRoutes");
const { initSubscriber, closeSubscriber } = require("./events/subscriber");

async function main() {
  await initSubscriber();

  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(express.json({ limit: "10kb" }));
  app.use(pinoHttp({ logger }));

  app.get("/health", (req, res) => res.json({ status: "ok", service: "notification-service" }));

  app.use("/notifications", verifyInternal, notificationRoutes);

  app.use((req, res) => res.status(404).json({ error: "Not found" }));

  app.use((err, req, res, next) => {
    logger.error({ err }, "Unhandled error");
    res.status(err.status || 500).json({ error: "Internal server error" });
  });

  const server = app.listen(config.port, () => {
    logger.info(`notification-service listening on port ${config.port}`);
  });

  const shutdown = async (signal) => {
    logger.info({ signal }, "Shutting down notification-service");
    server.close();
    await closeSubscriber();
    process.exit(0);
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((err) => {
  logger.error({ err }, "Failed to start notification-service");
  process.exit(1);
});

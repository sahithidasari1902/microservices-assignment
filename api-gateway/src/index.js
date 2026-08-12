const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
const pinoHttp = require("pino-http");

const config = require("./config");
const logger = require("./utils/logger");
const userRoutes = require("./routes/userRoutes");
const notificationRoutes = require("./routes/notificationRoutes");

const app = express();
app.disable("x-powered-by");
app.use(helmet());
app.use(cors({ origin: config.corsOrigins }));
app.use(express.json({ limit: "20kb" }));
app.use(pinoHttp({ logger }));

app.get("/health", (req, res) => res.json({ status: "ok", service: "api-gateway" }));

// Stricter limiter on auth endpoints (brute-force mitigation)
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false });
app.use("/api/auth", authLimiter);

// General limiter for everything else under /api
const generalLimiter = rateLimit({ windowMs: 60 * 1000, max: 120, standardHeaders: true, legacyHeaders: false });
app.use("/api", generalLimiter);

app.use("/api", userRoutes);
app.use("/api", notificationRoutes);

app.use((req, res) => res.status(404).json({ error: "Not found" }));

app.use((err, req, res, next) => {
  logger.error({ err }, "Unhandled error");
  res.status(err.status || 500).json({ error: "Internal server error" });
});

app.listen(config.port, () => {
  logger.info(`api-gateway listening on port ${config.port}`);
});

process.on("SIGINT", () => process.exit(0));
process.on("SIGTERM", () => process.exit(0));

require("dotenv").config();

function required(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required environment variable: ${name}`);
  return v;
}

module.exports = {
  port: parseInt(process.env.PORT || "8080", 10),
  nodeEnv: process.env.NODE_ENV || "development",
  userServiceUrl: process.env.USER_SERVICE_URL || "http://localhost:4001",
  notificationServiceUrl: process.env.NOTIFICATION_SERVICE_URL || "http://localhost:4002",
  jwtSecret: required("JWT_SECRET"),
  internalServiceSecret: required("INTERNAL_SERVICE_SECRET"),
  corsOrigins: (process.env.CORS_ORIGINS || "http://localhost:3000").split(","),
};

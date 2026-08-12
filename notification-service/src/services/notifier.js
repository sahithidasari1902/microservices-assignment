const logger = require("../utils/logger");

/**
 * Stand-in for a real delivery provider (SES, SendGrid, Twilio, FCM, ...).
 * Kept as a clearly-isolated module so swapping in a real provider only
 * touches this file - the event handling / reliability logic never changes.
 */
async function sendWelcomeEmail({ userId, name, email }) {
  logger.info({ userId, email }, `Sending welcome email to ${name} <${email}>`);
  // Simulate network latency / provider call
  await new Promise((r) => setTimeout(r, 50));
  return { channel: "email", template: "welcome", to: email, sentAt: new Date().toISOString() };
}

async function sendProfileUpdatedNotice({ userId, changes }) {
  logger.info({ userId, changes }, "Sending profile-updated notification");
  await new Promise((r) => setTimeout(r, 30));
  return { channel: "email", template: "profile-updated", sentAt: new Date().toISOString() };
}

module.exports = { sendWelcomeEmail, sendProfileUpdatedNotice };

/**
 * Records every notification that has been sent, keyed by the eventId that
 * triggered it. Because JetStream gives at-least-once delivery, the same
 * event can arrive more than once (e.g. after a crash before ack) - keeping
 * this map lets processing stay idempotent: we recognize a duplicate
 * eventId and skip re-sending rather than spamming the user twice.
 */
class NotificationStore {
  constructor() {
    this.processedEventIds = new Set();
    this.notificationsByUserId = new Map();
  }

  alreadyProcessed(eventId) {
    return this.processedEventIds.has(eventId);
  }

  record(eventId, userId, notification) {
    this.processedEventIds.add(eventId);
    const list = this.notificationsByUserId.get(userId) || [];
    list.push(notification);
    this.notificationsByUserId.set(userId, list);
  }

  listForUser(userId) {
    return this.notificationsByUserId.get(userId) || [];
  }
}

module.exports = new NotificationStore();

const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const userStore = require("../models/userStore");
const { publishEvent } = require("../events/publisher");
const config = require("../config");
const logger = require("../utils/logger");

async function register(req, res, next) {
  try {
    const { name, email, password } = req.body;

    if (userStore.emailExists(email)) {
      return res.status(409).json({ error: "A user with this email already exists" });
    }

    const passwordHash = await bcrypt.hash(password, config.bcryptSaltRounds);
    const user = userStore.create({ name, email, passwordHash });

    // Publish domain event asynchronously via NATS JetStream. This is the
    // *only* way notification-service learns about the new user - no REST,
    // no WebSocket, fully decoupled and durable.
    try {
      await publishEvent("events.user.created", {
        userId: user.id,
        name: user.name,
        email: user.email,
      });
    } catch (eventErr) {
      // We don't fail the HTTP request just because the async side-effect
      // couldn't be published immediately - but we log loudly so it's
      // visible and alertable. The user record itself is safely created.
      logger.error({ err: eventErr.message, userId: user.id }, "Failed to publish user.created event");
    }

    const token = jwt.sign({ sub: user.id, email: user.email }, config.jwtSecret, { expiresIn: "1h" });

    return res.status(201).json({ user: userStore.toPublic(user), token });
  } catch (err) {
    next(err);
  }
}

async function login(req, res, next) {
  try {
    const { email, password } = req.body;
    const user = userStore.findByEmail(email);
    if (!user) {
      return res.status(401).json({ error: "Invalid credentials" });
    }
    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: "Invalid credentials" });
    }
    const token = jwt.sign({ sub: user.id, email: user.email }, config.jwtSecret, { expiresIn: "1h" });
    return res.json({ user: userStore.toPublic(user), token });
  } catch (err) {
    next(err);
  }
}

async function getUser(req, res, next) {
  try {
    const user = userStore.findById(req.params.id);
    if (!user) return res.status(404).json({ error: "User not found" });
    return res.json({ user: userStore.toPublic(user) });
  } catch (err) {
    next(err);
  }
}

async function updateUser(req, res, next) {
  try {
    const existing = userStore.findById(req.params.id);
    if (!existing) return res.status(404).json({ error: "User not found" });

    const changes = {};
    if (req.body.name) changes.name = req.body.name;
    const updated = userStore.update(req.params.id, changes);

    try {
      await publishEvent("events.user.updated", { userId: updated.id, changes });
    } catch (eventErr) {
      logger.error({ err: eventErr.message, userId: updated.id }, "Failed to publish user.updated event");
    }

    return res.json({ user: userStore.toPublic(updated) });
  } catch (err) {
    next(err);
  }
}

async function deleteUser(req, res, next) {
  try {
    const existing = userStore.findById(req.params.id);
    if (!existing) return res.status(404).json({ error: "User not found" });

    userStore.delete(req.params.id);

    try {
      await publishEvent("events.user.deleted", { userId: req.params.id });
    } catch (eventErr) {
      logger.error({ err: eventErr.message, userId: req.params.id }, "Failed to publish user.deleted event");
    }

    return res.status(204).send();
  } catch (err) {
    next(err);
  }
}

module.exports = { register, login, getUser, updateUser, deleteUser };

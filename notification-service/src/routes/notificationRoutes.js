const express = require("express");
const { param, validationResult } = require("express-validator");
const notificationStore = require("../models/notificationStore");

const router = express.Router();

router.get(
  "/:userId",
  [param("userId").isUUID()],
  (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: "Validation failed", details: errors.array() });
    }
    const notifications = notificationStore.listForUser(req.params.userId);
    res.json({ userId: req.params.userId, notifications });
  }
);

module.exports = router;

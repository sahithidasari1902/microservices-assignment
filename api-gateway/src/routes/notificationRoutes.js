const express = require("express");
const config = require("../config");
const requireAuth = require("../middleware/requireAuth");
const { proxyRequest } = require("../utils/proxyRequest");

const router = express.Router();

router.get("/notifications/:userId", requireAuth, async (req, res) => {
  const result = await proxyRequest({
    baseUrl: config.notificationServiceUrl,
    method: "GET",
    path: `/notifications/${req.params.userId}`,
  });
  res.status(result.status).json(result.data);
});

module.exports = router;

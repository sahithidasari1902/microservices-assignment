const express = require("express");
const config = require("../config");
const requireAuth = require("../middleware/requireAuth");
const { proxyRequest } = require("../utils/proxyRequest");

const router = express.Router();

// Public - no JWT yet, this is how you obtain one
router.post("/auth/register", async (req, res) => {
  const result = await proxyRequest({
    baseUrl: config.userServiceUrl,
    method: "POST",
    path: "/users/register",
    body: req.body,
  });
  res.status(result.status).json(result.data);
});

router.post("/auth/login", async (req, res) => {
  const result = await proxyRequest({
    baseUrl: config.userServiceUrl,
    method: "POST",
    path: "/users/login",
    body: req.body,
  });
  res.status(result.status).json(result.data);
});

// Protected - caller must present a valid JWT issued above
router.get("/users/:id", requireAuth, async (req, res) => {
  const result = await proxyRequest({
    baseUrl: config.userServiceUrl,
    method: "GET",
    path: `/users/${req.params.id}`,
  });
  res.status(result.status).json(result.data);
});

router.patch("/users/:id", requireAuth, async (req, res) => {
  const result = await proxyRequest({
    baseUrl: config.userServiceUrl,
    method: "PATCH",
    path: `/users/${req.params.id}`,
    body: req.body,
  });
  res.status(result.status).json(result.data);
});

router.delete("/users/:id", requireAuth, async (req, res) => {
  const result = await proxyRequest({
    baseUrl: config.userServiceUrl,
    method: "DELETE",
    path: `/users/${req.params.id}`,
  });
  res.status(result.status).json(result.data);
});

module.exports = router;

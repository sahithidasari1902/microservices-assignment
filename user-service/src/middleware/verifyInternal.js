const config = require("../config");

/**
 * These services are never meant to be exposed directly to the public
 * internet - only the API Gateway should be able to reach them. In a real
 * deployment this is enforced at the network layer too (private subnet /
 * service mesh), but we add an application-layer check as defense in depth:
 * every request must carry a shared secret only the gateway knows.
 */
module.exports = function verifyInternal(req, res, next) {
  const provided = req.get("x-internal-secret");
  if (!provided || provided !== config.internalServiceSecret) {
    return res.status(403).json({ error: "Forbidden: direct access not permitted" });
  }
  next();
};

const config = require("../config");

module.exports = function verifyInternal(req, res, next) {
  const provided = req.get("x-internal-secret");
  if (!provided || provided !== config.internalServiceSecret) {
    return res.status(403).json({ error: "Forbidden: direct access not permitted" });
  }
  next();
};

const axios = require("axios");
const config = require("../config");
const logger = require("../utils/logger");

/**
 * Forwards a request to an internal service, attaching the shared
 * `x-internal-secret` so the downstream service knows it genuinely came
 * from the gateway (see verifyInternal middleware on each service).
 *
 * Internal service errors are translated into a sane HTTP response instead
 * of leaking axios/stack details to the public caller.
 */
async function proxyRequest({ baseUrl, method, path, body, params, timeoutMs = 5000 }) {
  try {
    const response = await axios({
      method,
      url: `${baseUrl}${path}`,
      data: body,
      params,
      timeout: timeoutMs,
      headers: { "x-internal-secret": config.internalServiceSecret },
      validateStatus: () => true, // we handle status forwarding ourselves
    });
    return { status: response.status, data: response.data };
  } catch (err) {
    logger.error({ err: err.message, baseUrl, path }, "Upstream service call failed");
    if (err.code === "ECONNABORTED") {
      return { status: 504, data: { error: "Upstream service timed out" } };
    }
    return { status: 502, data: { error: "Upstream service unavailable" } };
  }
}

module.exports = { proxyRequest };

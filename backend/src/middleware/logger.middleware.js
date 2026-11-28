import crypto from "node:crypto";
import { logger } from "../utils/logger.js";

/**
 * Attach a unique request ID to each incoming HTTP request and log response
 * status and latency once the response completes.
 */
export function requestLogger(req, res, next) {
  const requestId = req.headers["x-request-id"] || crypto.randomUUID();
  const startedAt = process.hrtime.bigint();

  req.requestId = String(requestId);
  res.setHeader("X-Request-Id", req.requestId);

  res.on("finish", () => {
    const durationNs = Number(process.hrtime.bigint() - startedAt);
    const durationMs = (durationNs / 1_000_000).toFixed(2);
    const message = `${req.method} ${req.originalUrl} ${res.statusCode} (${durationMs} ms)`;

    if (res.statusCode >= 500) {
      logger.error(message, { requestId: req.requestId });
    } else if (res.statusCode >= 400) {
      logger.warn(message, { requestId: req.requestId });
    } else {
      logger.info(message, { requestId: req.requestId });
    }
  });

  next();
}

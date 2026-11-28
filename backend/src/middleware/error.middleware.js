import env from "../config/env.js";

/**
 * Catch requests to routes that do not exist.
 */
export function notFoundHandler(req, res) {
  return res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
}

/**
 * Global Express error handler so unexpected errors return structured JSON.
 */
export function errorHandler(err, _req, res, _next) {
  const statusCode = err.statusCode || 500;
  const message = err.message || "Internal server error";

  if (env.nodeEnv !== "production") {
    console.error("[Error]", err);
  }

  return res.status(statusCode).json({
    success: false,
    message,
  });
}

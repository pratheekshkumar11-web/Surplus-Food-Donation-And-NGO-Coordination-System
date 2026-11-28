import { Prisma } from "@prisma/client";
import env from "../config/env.js";
import { AppError } from "../utils/AppError.js";
import { sendError } from "../utils/apiResponse.js";
import { logger, redactSecrets } from "../utils/logger.js";

/**
 * Forward requests to undefined routes into the centralized error handler.
 */
export function notFoundHandler(req, _res, next) {
  next(
    new AppError(
      `Route not found: ${req.method} ${req.originalUrl}`,
      404,
      "ROUTE_NOT_FOUND"
    )
  );
}

function normalizeError(err) {
  if (err instanceof AppError) {
    return err;
  }

  // Malformed JSON payload from express.json()
  if (err instanceof SyntaxError && err.type === "entity.parse.failed") {
    return AppError.badRequest("Malformed JSON request body", "INVALID_JSON");
  }

  // Prisma known constraint / lookup errors
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      return AppError.conflict("A record with this unique value already exists");
    }
    if (err.code === "P2025") {
      return AppError.notFound("Requested database record was not found");
    }
    if (err.code === "P2003") {
      return AppError.badRequest(
        "Referenced parent record does not exist",
        "INVALID_REFERENCE"
      );
    }
    if (err.code === "P2024") {
      return AppError.serviceUnavailable(
        "Database connection pool timed out; please retry"
      );
    }
  }

  if (
    err instanceof Prisma.PrismaClientInitializationError ||
    err instanceof Prisma.PrismaClientRustPanicError
  ) {
    return AppError.serviceUnavailable(
      "Database service is currently unavailable"
    );
  }

  return new AppError(
    env.nodeEnv === "production"
      ? "Internal server error"
      : err.message || "Internal server error",
    err.statusCode || 500,
    "INTERNAL_ERROR"
  );
}

/**
 * Centralized Express error-handling middleware.
 */
export function errorHandler(err, req, res, _next) {
  const normalized = normalizeError(err);

  logger.error(normalized.message, {
    requestId: req.requestId,
    method: req.method,
    path: req.originalUrl,
    statusCode: normalized.statusCode,
    code: normalized.code,
    ...(env.nodeEnv === "development" && !normalized.isOperational && err?.stack
      ? { stack: redactSecrets(err.stack) }
      : {}),
  });

  return sendError(res, {
    statusCode: normalized.statusCode,
    message: normalized.message,
    code: normalized.code,
    details: normalized.details,
    requestId: req.requestId || null,
  });
}

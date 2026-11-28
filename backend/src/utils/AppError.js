/**
 * Operational application error carrying an HTTP status code, machine-readable
 * error code, and optional structured validation details.
 */
export class AppError extends Error {
  constructor(
    message,
    statusCode = 500,
    code = "INTERNAL_ERROR",
    details = null
  ) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }

  static badRequest(message = "Bad request", code = "BAD_REQUEST", details = null) {
    return new AppError(message, 400, code, details);
  }

  static validationError(details = [], message = "Request validation failed") {
    return new AppError(message, 400, "VALIDATION_ERROR", details);
  }

  static unauthorized(message = "Authentication required") {
    return new AppError(message, 401, "UNAUTHORIZED");
  }

  static forbidden(message = "Insufficient permissions") {
    return new AppError(message, 403, "FORBIDDEN");
  }

  static notFound(message = "Resource not found") {
    return new AppError(message, 404, "NOT_FOUND");
  }

  static conflict(message = "Resource conflict") {
    return new AppError(message, 409, "CONFLICT");
  }

  static serviceUnavailable(
    message = "Required service is currently unavailable",
    details = null
  ) {
    return new AppError(message, 503, "SERVICE_UNAVAILABLE", details);
  }
}

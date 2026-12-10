/**
 * Expected ("operational") error: wrong input, missing auth, unknown resource...
 * The error handler sends its message to the client. Any other error is a bug
 * and only gets a generic message in production.
 */
class AppError extends Error {
  constructor(message, statusCode = 500, details) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.status = statusCode >= 400 && statusCode < 500 ? "fail" : "error";
    this.isOperational = true;
    if (details) this.details = details;

    Error.captureStackTrace(this, this.constructor);
  }
}

module.exports = AppError;

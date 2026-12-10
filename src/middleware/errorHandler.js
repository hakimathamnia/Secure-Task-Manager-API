const AppError = require("../utils/AppError");
const env = require("../config/env");

// ---- Turns known library errors into clear operational errors ----

function fromCastError(err) {
  return new AppError(`Invalid ${err.path}: ${err.value}`, 400);
}

function fromDuplicateKey(err) {
  const field = Object.keys(err.keyValue || {})[0] || "field";
  const message = field === "email" ? "An account with this email already exists." : `This ${field} is already used.`;
  return new AppError(message, 409);
}

function fromValidationError(err) {
  const details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
  return new AppError("Invalid input data.", 400, details);
}

function fromBodyParserError(err) {
  if (err.type === "entity.too.large") return new AppError("Request body is too large.", 413);
  return new AppError("Request body must be valid JSON.", 400);
}

function normalizeError(err) {
  if (err instanceof AppError) return err;
  if (err.name === "CastError") return fromCastError(err);
  if (err.code === 11000) return fromDuplicateKey(err);
  if (err.name === "ValidationError") return fromValidationError(err);
  if (err.name === "TokenExpiredError") return new AppError("Your session has expired. Please log in again.", 401);
  if (err.name === "JsonWebTokenError") return new AppError("Invalid session. Please log in again.", 401);
  if (err.type === "entity.parse.failed" || err.type === "entity.too.large") return fromBodyParserError(err);
  return err; // unknown error: a bug
}

// ---- Centralized error-handling middleware (4 arguments) ----

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const error = normalizeError(err);
  const statusCode = error.statusCode || 500;

  if (!error.isOperational) {
    // Bugs are logged on the server, their details never reach the client in production
    console.error("UNEXPECTED ERROR", err);
  }

  const body = {
    status: error.status || "error",
    message: error.isOperational ? error.message : "Something went wrong. Please try again later.",
  };
  if (error.details) body.details = error.details;

  if (!env.isProduction && !env.isTest) {
    body.originalMessage = err.message;
    body.stack = err.stack;
  }

  res.status(statusCode).json(body);
}

module.exports = { errorHandler, normalizeError };

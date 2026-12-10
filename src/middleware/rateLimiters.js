const { rateLimit } = require("express-rate-limit");
const AppError = require("../utils/AppError");

function createLimiter({ windowMs, limit, message, skipSuccessfulRequests = false }) {
  return rateLimit({
    windowMs,
    limit,
    skipSuccessfulRequests,
    standardHeaders: "draft-8", // RateLimit headers tell the client how many requests are left
    legacyHeaders: false,
    // Goes through the error handler, so the response has the same format as other errors
    handler: (req, res, next) => next(new AppError(message, 429)),
  });
}

/**
 * - api: every route, against scraping and abuse
 * - login: brute force protection, only failed attempts are counted
 * - signup: against mass account creation
 */
function createRateLimiters(limits = {}) {
  return {
    api: createLimiter({
      windowMs: 15 * 60 * 1000,
      limit: limits.api ?? 300,
      message: "Too many requests from this IP. Please try again in 15 minutes.",
    }),
    login: createLimiter({
      windowMs: 15 * 60 * 1000,
      limit: limits.login ?? 5,
      skipSuccessfulRequests: true,
      message: "Too many failed login attempts. Please try again in 15 minutes.",
    }),
    signup: createLimiter({
      windowMs: 60 * 60 * 1000,
      limit: limits.signup ?? 10,
      message: "Too many accounts created from this IP. Please try again in an hour.",
    }),
  };
}

module.exports = createRateLimiters;

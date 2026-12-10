const express = require("express");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const mongoSanitize = require("express-mongo-sanitize");
const xss = require("xss-clean");

const env = require("./config/env");
const { configurePassport } = require("./config/passport");
const createRateLimiters = require("./middleware/rateLimiters");
const createAuthRouter = require("./routes/authRoutes");
const taskRoutes = require("./routes/taskRoutes");
const { errorHandler } = require("./middleware/errorHandler");
const AppError = require("./utils/AppError");

/**
 * @param {object} options
 * @param {object} options.rateLimits - overrides the limits (used by the tests)
 */
function createApp({ rateLimits } = {}) {
  const app = express();
  const limiters = createRateLimiters(rateLimits);
  const passport = configurePassport();

  // Behind a reverse proxy (Render, Heroku...), the real client IP is in X-Forwarded-For
  if (env.trustProxy) app.set("trust proxy", 1);

  // 1) Security headers
  app.use(helmet());

  // 2) Global rate limit
  app.use(limiters.api);

  // 3) Body and cookies (bodies above 10 kb are refused)
  app.use(express.json({ limit: "10kb" }));
  app.use(cookieParser());

  // 4) Input sanitization, after the body is parsed
  app.use(mongoSanitize()); // removes keys starting with $ or containing . (NoSQL injection)
  app.use(xss()); // escapes HTML in body, query and params

  app.use(passport.initialize());

  // 5) Routes
  app.get("/", (req, res) => {
    res.json({ status: "success", message: "Secure Task Manager API", docs: "See README.md" });
  });
  app.use("/auth", createAuthRouter(limiters));
  app.use("/tasks", taskRoutes);

  // 6) Unknown routes
  app.all("*", (req, res, next) => {
    next(new AppError(`Cannot find ${req.method} ${req.originalUrl} on this server.`, 404));
  });

  // 7) Centralized error handling
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };

const express = require("express");
const authController = require("../controllers/authController");
const verifyToken = require("../middleware/verifyToken");
const AppError = require("../utils/AppError");
const { passport } = require("../config/passport");
const env = require("../config/env");

function createAuthRouter(limiters) {
  const router = express.Router();

  router.post("/signup", limiters.signup, authController.signup);
  router.post("/login", limiters.login, authController.login);
  router.post("/logout", authController.logout);
  router.get("/me", verifyToken, authController.getMe);

  // ---- Google OAuth (Passport). JWT cookie instead of a server session ----
  const requireGoogle = (req, res, next) =>
    env.google.enabled
      ? next()
      : next(new AppError("Google login is not configured on this server (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).", 503));

  router.get(
    "/google",
    requireGoogle,
    passport.authenticate("google", { scope: ["profile", "email"], session: false, prompt: "select_account" })
  );

  router.get(
    "/google/callback",
    requireGoogle,
    passport.authenticate("google", { session: false, failureRedirect: "/auth/google/failure" }),
    authController.googleCallback
  );

  router.get("/google/failure", authController.googleFailure);

  return router;
}

module.exports = createAuthRouter;

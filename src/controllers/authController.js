const User = require("../models/User");
const AppError = require("../utils/AppError");
const catchAsync = require("../utils/catchAsync");
const pick = require("../utils/pick");
const { sendToken, setTokenCookie, clearTokenCookie } = require("../utils/token");
const env = require("../config/env");

// POST /auth/signup
exports.signup = catchAsync(async (req, res) => {
  // Only these fields are accepted: a client cannot set googleId, createdAt...
  const data = pick(req.body, ["name", "email", "password"]);
  const user = await User.create(data);

  sendToken(user, 201, res);
});

// POST /auth/login
exports.login = catchAsync(async (req, res) => {
  const { email, password } = req.body;

  if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
    throw new AppError("Please provide an email and a password.", 400);
  }

  const user = await User.findOne({ email: email.toLowerCase().trim() }).select("+password");

  // Same message for a wrong email and a wrong password: does not reveal which accounts exist
  if (!user || !(await user.correctPassword(password))) {
    throw new AppError("Incorrect email or password.", 401);
  }

  sendToken(user, 200, res);
});

// POST /auth/logout
exports.logout = (req, res) => {
  clearTokenCookie(res);
  res.status(200).json({ status: "success", message: "Logged out." });
};

// GET /auth/me
exports.getMe = (req, res) => {
  res.status(200).json({ status: "success", data: { user: req.user } });
};

// GET /auth/google/callback (after Passport has authenticated the Google user)
exports.googleCallback = (req, res) => {
  if (env.clientUrl) {
    // Front end: set the cookie, then go back to the app
    setTokenCookie(req.user, res);
    return res.redirect(env.clientUrl);
  }
  sendToken(req.user, 200, res);
};

exports.googleFailure = (req, res, next) => {
  next(new AppError("Google authentication failed.", 401));
};


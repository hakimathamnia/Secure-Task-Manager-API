const User = require("../models/User");
const AppError = require("../utils/AppError");
const catchAsync = require("../utils/catchAsync");
const { COOKIE_NAME, verifyJwt } = require("../utils/token");

/**
 * Protects private routes: reads the JWT from the HTTP-only cookie, checks it
 * and loads the user in req.user.
 * Invalid or expired tokens are turned into 401 errors by the error handler.
 */
const verifyToken = catchAsync(async (req, res, next) => {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) {
    throw new AppError("You are not logged in. Please log in to get access.", 401);
  }

  const decoded = verifyJwt(token);

  // The account may have been deleted since the token was issued
  const user = await User.findById(decoded.id).select("+passwordChangedAt");
  if (!user) {
    throw new AppError("The user of this session no longer exists.", 401);
  }

  // A password change invalidates the tokens issued before it
  if (user.changedPasswordAfter(decoded.iat)) {
    throw new AppError("Your password was changed recently. Please log in again.", 401);
  }

  req.user = user;
  next();
});

module.exports = verifyToken;

const jwt = require("jsonwebtoken");
const env = require("../config/env");

const COOKIE_NAME = "jwt";
const ALGORITHM = "HS256";

function signToken(userId) {
  return jwt.sign({ id: userId }, env.jwt.secret, {
    algorithm: ALGORITHM,
    expiresIn: env.jwt.expiresIn,
  });
}

// Only HS256 is accepted, so a token signed with another algorithm ("none"...) is rejected
function verifyJwt(token) {
  return jwt.verify(token, env.jwt.secret, { algorithms: [ALGORITHM] });
}

function cookieOptions() {
  return {
    httpOnly: true, // not readable from JavaScript: protects the token against XSS
    secure: env.isProduction, // HTTPS only in production (localhost uses HTTP)
    sameSite: "lax", // not sent with cross-site POST/DELETE requests (CSRF protection)
    path: "/",
  };
}

// Creates the token and stores it in the HTTP-only cookie
function setTokenCookie(user, res) {
  res.cookie(COOKIE_NAME, signToken(user.id), {
    ...cookieOptions(),
    maxAge: env.jwt.cookieMaxAgeMs,
  });
}

// Sets the cookie and returns the user (the token itself is never in the body)
function sendToken(user, statusCode, res) {
  setTokenCookie(user, res);
  res.status(statusCode).json({ status: "success", data: { user } });
}

function clearTokenCookie(res) {
  res.clearCookie(COOKIE_NAME, cookieOptions());
}

module.exports = { COOKIE_NAME, signToken, verifyJwt, setTokenCookie, sendToken, clearTokenCookie, cookieOptions };

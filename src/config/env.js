const path = require("path");

// Built-in .env loader (Node 20.12+). Real environment variables win.
try {
  process.loadEnvFile(path.join(__dirname, "..", "..", ".env"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

const nodeEnv = process.env.NODE_ENV || "development";

function required(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing environment variable ${name}. Copy .env.example to .env and fill it in.`);
  }
  return value;
}

const jwtSecret = required("JWT_SECRET");
if (jwtSecret.length < 32) {
  throw new Error("JWT_SECRET must be at least 32 characters long.");
}

const google = {
  clientID: process.env.GOOGLE_CLIENT_ID || "",
  clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
  callbackURL: process.env.GOOGLE_CALLBACK_URL || "http://localhost:3000/auth/google/callback",
};
google.enabled = Boolean(google.clientID && google.clientSecret);

module.exports = {
  nodeEnv,
  isProduction: nodeEnv === "production",
  isTest: nodeEnv === "test",
  port: Number(process.env.PORT) || 3000,
  mongoUri: process.env.MONGO_URI || "mongodb://127.0.0.1:27017/task-manager",
  jwt: {
    secret: jwtSecret,
    expiresIn: process.env.JWT_EXPIRES_IN || "1d",
    cookieMaxAgeMs: (Number(process.env.JWT_COOKIE_EXPIRES_DAYS) || 1) * 24 * 60 * 60 * 1000,
  },
  google,
  clientUrl: process.env.CLIENT_URL || "",
  trustProxy: process.env.TRUST_PROXY === "true",
};

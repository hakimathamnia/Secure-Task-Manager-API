const passport = require("passport");
const { Strategy: GoogleStrategy } = require("passport-google-oauth20");
const User = require("../models/User");
const AppError = require("../utils/AppError");
const env = require("./env");

/**
 * Finds the user of a Google profile, or creates it.
 * 1. Known Google id: returns the user
 * 2. Same email as an existing account and email verified by Google: links Google to it
 * 3. Otherwise: creates a new account (no password)
 */
async function findOrCreateGoogleUser(profile) {
  const emailEntry = profile.emails?.[0];
  const email = emailEntry?.value?.toLowerCase();
  if (!email) {
    throw new AppError("Your Google account does not share an email address.", 400);
  }

  const existing = await User.findOne({ googleId: profile.id });
  if (existing) return existing;

  const byEmail = await User.findOne({ email });
  if (byEmail) {
    // Linking without a verified email would let someone take over the account
    const verified = emailEntry.verified === true || profile._json?.email_verified === true;
    if (!verified) {
      throw new AppError("This email is already registered. Log in with your password.", 409);
    }
    byEmail.googleId = profile.id;
    await byEmail.save({ validateModifiedOnly: true });
    return byEmail;
  }

  return User.create({
    name: (profile.displayName || email.split("@")[0]).slice(0, 50),
    email,
    googleId: profile.id,
    avatar: profile.photos?.[0]?.value,
  });
}

function configurePassport() {
  if (!env.google.enabled) return passport;

  passport.use(
    new GoogleStrategy(
      {
        clientID: env.google.clientID,
        clientSecret: env.google.clientSecret,
        callbackURL: env.google.callbackURL,
      },
      (accessToken, refreshToken, profile, done) => {
        findOrCreateGoogleUser(profile)
          .then((user) => done(null, user))
          .catch(done);
      }
    )
  );
  return passport;
}

module.exports = { configurePassport, findOrCreateGoogleUser, passport };

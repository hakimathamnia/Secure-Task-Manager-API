const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SALT_ROUNDS = 12;

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
      minlength: [2, "Name must be at least 2 characters"],
      maxlength: [50, "Name must be at most 50 characters"],
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: [254, "Email is too long"],
      match: [EMAIL_PATTERN, "Please provide a valid email address"],
    },
    // Not required for accounts created with Google
    password: {
      type: String,
      minlength: [8, "Password must be at least 8 characters"],
      maxlength: [72, "Password must be at most 72 characters"], // bcrypt limit
      required: [
        function passwordRequired() {
          return !this.googleId;
        },
        "Password is required",
      ],
      select: false, // never returned by queries unless asked explicitly
    },
    googleId: { type: String, unique: true, sparse: true, select: false },
    avatar: String,
    passwordChangedAt: { type: Date, select: false },
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        delete ret.password;
        delete ret.googleId;
        delete ret.passwordChangedAt;
        return ret;
      },
    },
  }
);

// Hashes the password only when it was set or changed
userSchema.pre("save", async function hashPassword() {
  if (!this.isModified("password") || !this.password) return;

  this.password = await bcrypt.hash(this.password, SALT_ROUNDS);
  if (!this.isNew) {
    // 1 s earlier: the new token is always issued after this date
    this.passwordChangedAt = new Date(Date.now() - 1000);
  }
});

userSchema.methods.correctPassword = function correctPassword(candidate) {
  if (!this.password) return Promise.resolve(false); // Google account without password
  return bcrypt.compare(candidate, this.password);
};

// True if the password changed after the token was issued (token must be refused)
userSchema.methods.changedPasswordAfter = function changedPasswordAfter(jwtIssuedAt) {
  if (!this.passwordChangedAt) return false;
  return Math.floor(this.passwordChangedAt.getTime() / 1000) > jwtIssuedAt;
};

module.exports = mongoose.model("User", userSchema);

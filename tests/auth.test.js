const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const helpers = require("./helpers");

const { request, VALID_USER } = helpers;
let app;

before(helpers.connectTestDb);
after(helpers.closeTestDb);
beforeEach(async () => {
  await helpers.clearTestDb();
  app = helpers.buildApp();
});

function getCookie(res) {
  return (res.headers["set-cookie"] || []).find((c) => c.startsWith("jwt="));
}

describe("signup", () => {
  test("creates the user and sets an HTTP-only JWT cookie", async () => {
    const res = await request(app).post("/auth/signup").send(VALID_USER);

    assert.equal(res.status, 201);
    assert.equal(res.body.data.user.email, "hakim@example.com");
    assert.equal(res.body.data.user.password, undefined, "the password is never returned");
    assert.equal(res.body.token, undefined, "the token is only in the cookie");

    const cookie = getCookie(res);
    assert.ok(cookie, "jwt cookie is set");
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
  });

  test("stores the password hashed with bcrypt", async () => {
    await request(app).post("/auth/signup").send(VALID_USER);
    const User = require("../src/models/User");
    const user = await User.findOne({ email: VALID_USER.email }).select("+password");

    assert.notEqual(user.password, VALID_USER.password);
    assert.match(user.password, /^\$2[aby]\$12\$/);
  });

  test("refuses an email that is already used", async () => {
    await request(app).post("/auth/signup").send(VALID_USER);
    const res = await request(app).post("/auth/signup").send({ ...VALID_USER, email: "HAKIM@example.com" });

    assert.equal(res.status, 409);
    assert.match(res.body.message, /already exists/);
  });

  test("returns every validation error", async () => {
    const res = await request(app).post("/auth/signup").send({ name: "H", email: "nope", password: "123" });

    assert.equal(res.status, 400);
    const fields = res.body.details.map((d) => d.field).sort();
    assert.deepEqual(fields, ["email", "name", "password"]);
  });

  test("ignores fields that are not allowed (mass assignment)", async () => {
    const res = await request(app)
      .post("/auth/signup")
      .send({ ...VALID_USER, googleId: "hacked", createdAt: "2000-01-01" });

    assert.equal(res.status, 201);
    assert.notEqual(new Date(res.body.data.user.createdAt).getFullYear(), 2000);
  });
});

describe("login and logout", () => {
  beforeEach(async () => {
    await request(app).post("/auth/signup").send(VALID_USER);
  });

  test("logs in with the right password", async () => {
    const res = await request(app)
      .post("/auth/login")
      .send({ email: VALID_USER.email, password: VALID_USER.password });

    assert.equal(res.status, 200);
    assert.ok(getCookie(res));
  });

  test("gives the same message for a wrong password and an unknown email", async () => {
    const wrongPassword = await request(app).post("/auth/login").send({ email: VALID_USER.email, password: "wrong-password" });
    const unknownEmail = await request(app).post("/auth/login").send({ email: "nobody@example.com", password: "whatever123" });

    assert.equal(wrongPassword.status, 401);
    assert.equal(unknownEmail.status, 401);
    assert.equal(wrongPassword.body.message, unknownEmail.body.message);
  });

  test("requires an email and a password", async () => {
    const res = await request(app).post("/auth/login").send({ email: VALID_USER.email });
    assert.equal(res.status, 400);
  });

  test("logout clears the cookie, then /auth/me is refused", async () => {
    const agent = request.agent(app);
    await agent.post("/auth/login").send({ email: VALID_USER.email, password: VALID_USER.password });
    assert.equal((await agent.get("/auth/me")).status, 200);

    const res = await agent.post("/auth/logout");
    assert.equal(res.status, 200);
    assert.match(getCookie(res), /Expires=Thu, 01 Jan 1970/);

    assert.equal((await agent.get("/auth/me")).status, 401);
  });
});

describe("verifyToken middleware", () => {
  test("refuses a request without a cookie", async () => {
    const res = await request(app).get("/auth/me");
    assert.equal(res.status, 401);
    assert.match(res.body.message, /not logged in/);
  });

  test("refuses a token signed with another secret", async () => {
    const forged = jwt.sign({ id: "64b000000000000000000000" }, "another-secret-that-is-long-enough-1234");
    const res = await request(app).get("/auth/me").set("Cookie", `jwt=${forged}`);

    assert.equal(res.status, 401);
    assert.match(res.body.message, /Invalid session/);
  });

  test("refuses an expired token", async () => {
    const { user } = await helpers.signupAgent(app);
    const expired = jwt.sign({ id: user.id }, process.env.JWT_SECRET, { expiresIn: -10 });
    const res = await request(app).get("/auth/me").set("Cookie", `jwt=${expired}`);

    assert.equal(res.status, 401);
    assert.match(res.body.message, /expired/);
  });

  test("refuses a token with the 'none' algorithm", async () => {
    const { user } = await helpers.signupAgent(app);
    const unsigned = jwt.sign({ id: user.id }, null, { algorithm: "none" });
    const res = await request(app).get("/auth/me").set("Cookie", `jwt=${unsigned}`);

    assert.equal(res.status, 401);
  });

  test("refuses the token of a deleted user", async () => {
    const { agent, user } = await helpers.signupAgent(app);
    const User = require("../src/models/User");
    await User.findByIdAndDelete(user.id);

    const res = await agent.get("/auth/me");
    assert.equal(res.status, 401);
    assert.match(res.body.message, /no longer exists/);
  });

  test("returns the logged in user", async () => {
    const { agent } = await helpers.signupAgent(app);
    const res = await agent.get("/auth/me");

    assert.equal(res.status, 200);
    assert.equal(res.body.data.user.name, VALID_USER.name);
  });
});

describe("Google OAuth", () => {
  test("answers 503 when Google is not configured", async () => {
    const res = await request(app).get("/auth/google");
    assert.equal(res.status, 503);
    assert.match(res.body.message, /not configured/);
  });

  const { findOrCreateGoogleUser } = require("../src/config/passport");
  const profile = (overrides = {}) => ({
    id: "google-123",
    displayName: "Hakim Athamnia",
    emails: [{ value: "Hakim.Google@example.com", verified: true }],
    photos: [{ value: "https://example.com/photo.jpg" }],
    ...overrides,
  });

  test("creates a new account without password on first login", async () => {
    const user = await findOrCreateGoogleUser(profile());

    assert.equal(user.email, "hakim.google@example.com");
    assert.equal(user.avatar, "https://example.com/photo.jpg");
    assert.equal(await user.correctPassword("anything"), false);
  });

  test("returns the same account on the next login", async () => {
    const first = await findOrCreateGoogleUser(profile());
    const second = await findOrCreateGoogleUser(profile());
    assert.equal(first.id, second.id);
  });

  test("links Google to an existing account with the same verified email", async () => {
    const { user } = await helpers.signupAgent(app);
    const linked = await findOrCreateGoogleUser(profile({ emails: [{ value: user.email, verified: true }] }));

    assert.equal(linked.id, user.id);
  });

  test("refuses to link when Google has not verified the email", async () => {
    const { user } = await helpers.signupAgent(app);
    await assert.rejects(
      findOrCreateGoogleUser(profile({ emails: [{ value: user.email, verified: false }] })),
      { statusCode: 409 }
    );
  });
});

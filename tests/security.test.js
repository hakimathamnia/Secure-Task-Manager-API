const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const helpers = require("./helpers");
const AppError = require("../src/utils/AppError");
const catchAsync = require("../src/utils/catchAsync");

const { request, VALID_USER } = helpers;
let app;

before(helpers.connectTestDb);
after(helpers.closeTestDb);
beforeEach(async () => {
  await helpers.clearTestDb();
  app = helpers.buildApp();
});

describe("security headers (helmet)", () => {
  test("sets the protective headers and hides Express", async () => {
    const res = await request(app).get("/");

    assert.equal(res.headers["x-content-type-options"], "nosniff");
    assert.ok(res.headers["content-security-policy"]);
    assert.ok(res.headers["strict-transport-security"]);
    assert.equal(res.headers["x-powered-by"], undefined);
  });
});

describe("input sanitization", () => {
  test("blocks a NoSQL injection on login (express-mongo-sanitize)", async () => {
    await request(app).post("/auth/signup").send(VALID_USER);

    // Without sanitization, { "$gt": "" } would match any user
    const res = await request(app)
      .post("/auth/login")
      .send({ email: { $gt: "" }, password: { $gt: "" } });

    assert.equal(res.status, 400);
  });

  test("escapes HTML in the input (xss-clean)", async () => {
    const { agent } = await helpers.signupAgent(app);
    const res = await agent.post("/tasks").send({ title: '<script>alert("xss")</script>Buy milk' });

    assert.equal(res.status, 201);
    assert.doesNotMatch(res.body.data.task.title, /<script>/);
    assert.match(res.body.data.task.title, /&lt;script>/);
  });

  test("refuses a body larger than 10 kb", async () => {
    const res = await request(app).post("/auth/signup").send({ name: "x".repeat(20 * 1024) });
    assert.equal(res.status, 413);
  });

  test("refuses invalid JSON with a clear message", async () => {
    const res = await request(app).post("/auth/login").set("Content-Type", "application/json").send("{ bad json");
    assert.equal(res.status, 400);
    assert.match(res.body.message, /valid JSON/);
  });
});

describe("rate limiting", () => {
  test("blocks the login after too many failed attempts", async () => {
    const limitedApp = helpers.buildApp({ api: 1000, login: 3, signup: 1000 });
    await request(limitedApp).post("/auth/signup").send(VALID_USER);

    const attempt = () => request(limitedApp).post("/auth/login").send({ email: VALID_USER.email, password: "wrong-password" });
    for (let i = 0; i < 3; i++) assert.equal((await attempt()).status, 401);

    const blocked = await attempt();
    assert.equal(blocked.status, 429);
    assert.match(blocked.body.message, /Too many failed login attempts/);
    assert.ok(blocked.headers["ratelimit"] || blocked.headers["ratelimit-policy"]);
  });

  test("successful logins are not counted", async () => {
    const limitedApp = helpers.buildApp({ api: 1000, login: 2, signup: 1000 });
    await request(limitedApp).post("/auth/signup").send(VALID_USER);

    for (let i = 0; i < 4; i++) {
      const res = await request(limitedApp).post("/auth/login").send({ email: VALID_USER.email, password: VALID_USER.password });
      assert.equal(res.status, 200);
    }
  });
});

describe("error handling", () => {
  test("AppError is operational with fail/error status", () => {
    const notFound = new AppError("Not found", 404);
    const server = new AppError("Down", 503);

    assert.equal(notFound.status, "fail");
    assert.equal(server.status, "error");
    assert.equal(notFound.isOperational, true);
    assert.ok(notFound.stack);
  });

  test("catchAsync sends async errors to next()", async () => {
    const error = new Error("boom");
    const handler = catchAsync(async () => {
      throw error;
    });

    const received = await new Promise((resolve) => handler({}, {}, resolve));
    assert.equal(received, error);
  });

  test("unknown routes return a JSON 404", async () => {
    const res = await request(app).get("/nothing-here");
    assert.equal(res.status, 404);
    assert.deepEqual(Object.keys(res.body).sort(), ["message", "status"]);
    assert.equal(res.body.status, "fail");
  });

  test("errors never expose the stack trace in test/production", async () => {
    const res = await request(app).post("/auth/login").send({});
    assert.equal(res.body.stack, undefined);
  });
});

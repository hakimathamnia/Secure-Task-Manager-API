const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const helpers = require("./helpers");

const { request } = helpers;
let app;
let alice;
let bob;

before(helpers.connectTestDb);
after(helpers.closeTestDb);
beforeEach(async () => {
  await helpers.clearTestDb();
  app = helpers.buildApp();
  alice = await helpers.signupAgent(app, { name: "Alice", email: "alice@example.com", password: "AlicePass123" });
  bob = await helpers.signupAgent(app, { name: "Bob", email: "bob@example.com", password: "BobPass12345" });
});

async function createTask(agent, body = { title: "Write the README" }) {
  const res = await agent.post("/tasks").send(body);
  assert.equal(res.status, 201);
  return res.body.data.task;
}

describe("authentication is required", () => {
  for (const [method, path] of [
    ["get", "/tasks"],
    ["post", "/tasks"],
    ["delete", "/tasks/64b000000000000000000000"],
  ]) {
    test(`${method.toUpperCase()} ${path} without login returns 401`, async () => {
      const res = await request(app)[method](path);
      assert.equal(res.status, 401);
    });
  }
});

describe("POST /tasks", () => {
  test("creates a task owned by the logged in user", async () => {
    const task = await createTask(alice.agent, { title: "  Prepare the demo  ", priority: "high" });

    assert.equal(task.title, "Prepare the demo");
    assert.equal(task.priority, "high");
    assert.equal(task.completed, false);
    assert.equal(task.owner, alice.user.id);
  });

  test("ignores an owner sent in the body", async () => {
    const task = await createTask(alice.agent, { title: "Sneaky", owner: bob.user.id });
    assert.equal(task.owner, alice.user.id);
  });

  test("validates the data", async () => {
    const res = await alice.agent.post("/tasks").send({ title: "", priority: "urgent" });

    assert.equal(res.status, 400);
    const fields = res.body.details.map((d) => d.field).sort();
    assert.deepEqual(fields, ["priority", "title"]);
  });
});

describe("GET /tasks", () => {
  test("returns only the tasks of the user, newest first", async () => {
    await createTask(alice.agent, { title: "Alice 1" });
    await createTask(alice.agent, { title: "Alice 2" });
    await createTask(bob.agent, { title: "Bob 1" });

    const res = await alice.agent.get("/tasks");

    assert.equal(res.status, 200);
    assert.equal(res.body.results, 2);
    assert.deepEqual(res.body.data.tasks.map((t) => t.title), ["Alice 2", "Alice 1"]);
  });

  test("filters by completed", async () => {
    await createTask(alice.agent, { title: "Done", completed: true });
    await createTask(alice.agent, { title: "Todo" });

    const res = await alice.agent.get("/tasks?completed=true");
    assert.deepEqual(res.body.data.tasks.map((t) => t.title), ["Done"]);

    assert.equal((await alice.agent.get("/tasks?completed=maybe")).status, 400);
  });
});

describe("ownership of a task", () => {
  test("the owner can read, update and delete the task", async () => {
    const task = await createTask(alice.agent);

    assert.equal((await alice.agent.get(`/tasks/${task.id}`)).status, 200);

    const updated = await alice.agent.patch(`/tasks/${task.id}`).send({ completed: true });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.data.task.completed, true);

    assert.equal((await alice.agent.delete(`/tasks/${task.id}`)).status, 204);
    assert.equal((await alice.agent.get(`/tasks/${task.id}`)).status, 404);
  });

  test("another user can neither read, update nor delete it (404)", async () => {
    const task = await createTask(alice.agent);

    assert.equal((await bob.agent.get(`/tasks/${task.id}`)).status, 404);
    assert.equal((await bob.agent.patch(`/tasks/${task.id}`).send({ title: "Hacked" })).status, 404);
    assert.equal((await bob.agent.delete(`/tasks/${task.id}`)).status, 404);

    // The task is still there and unchanged
    const res = await alice.agent.get(`/tasks/${task.id}`);
    assert.equal(res.body.data.task.title, task.title);
  });

  test("a malformed id returns 400", async () => {
    const res = await alice.agent.delete("/tasks/123");
    assert.equal(res.status, 400);
    assert.match(res.body.message, /Invalid id/);
  });

  test("PATCH validates the new values", async () => {
    const task = await createTask(alice.agent);
    assert.equal((await alice.agent.patch(`/tasks/${task.id}`).send({ priority: "urgent" })).status, 400);
    assert.equal((await alice.agent.patch(`/tasks/${task.id}`).send({ owner: bob.user.id })).status, 400);
  });
});

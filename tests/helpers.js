// Test environment: must be set before the app is required
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-that-is-at-least-32-characters-long";
process.env.GOOGLE_CLIENT_ID = "";
process.env.GOOGLE_CLIENT_SECRET = "";

const mongoose = require("mongoose");
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");
const { createApp } = require("../src/app");

let mongod;

// Real MongoDB in memory: no installation, and the tests never touch your database
async function connectTestDb() {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await mongoose.connection.syncIndexes(); // unique email index
}

async function clearTestDb() {
  const collections = Object.values(mongoose.connection.collections);
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
}

async function closeTestDb() {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
}

// High limits by default, so the rate limiters do not interfere with other tests
function buildApp(rateLimits = { api: 10000, login: 1000, signup: 1000 }) {
  return createApp({ rateLimits });
}

const VALID_USER = { name: "Hakim Athamnia", email: "hakim@example.com", password: "Str0ngPassw0rd!" };

// Returns a supertest agent: it keeps the cookies, like a browser
async function signupAgent(app, user = VALID_USER) {
  const agent = request.agent(app);
  const res = await agent.post("/auth/signup").send(user);
  if (res.status !== 201) throw new Error(`Signup failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { agent, user: res.body.data.user };
}

module.exports = { connectTestDb, clearTestDb, closeTestDb, buildApp, signupAgent, VALID_USER, request };

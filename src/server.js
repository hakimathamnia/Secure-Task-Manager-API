const mongoose = require("mongoose");
const env = require("./config/env");
const { createApp } = require("./app");

// A bug in synchronous code: the process state is unknown, stop it
process.on("uncaughtException", (err) => {
  console.error("UNCAUGHT EXCEPTION, shutting down", err);
  process.exit(1);
});

async function start() {
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 10000 });
  console.log("Connected to MongoDB");

  const server = createApp().listen(env.port, () => {
    console.log(`API running at http://localhost:${env.port} (${env.nodeEnv})`);
  });

  // A rejected promise nobody handled: close the server cleanly, then exit
  process.on("unhandledRejection", (err) => {
    console.error("UNHANDLED REJECTION, shutting down", err);
    server.close(() => process.exit(1));
  });

  // Ctrl+C or stop signal from the hosting platform
  const shutdown = (signal) => {
    console.log(`${signal} received, closing the server`);
    server.close(async () => {
      await mongoose.connection.close();
      process.exit(0);
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start().catch((err) => {
  console.error("Could not start the server:", err.message);
  process.exit(1);
});

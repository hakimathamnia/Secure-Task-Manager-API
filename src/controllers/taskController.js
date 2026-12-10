const Task = require("../models/Task");
const AppError = require("../utils/AppError");
const catchAsync = require("../utils/catchAsync");
const pick = require("../utils/pick");

const EDITABLE_FIELDS = ["title", "description", "completed", "priority", "dueDate"];

// Every query is filtered by owner: a user can never read or change the task of
// another user. A task of someone else answers 404 (not 403) so that the API
// does not reveal that the id exists.
const ownTask = (req) => ({ _id: req.params.id, owner: req.user.id });

// POST /tasks
exports.createTask = catchAsync(async (req, res) => {
  const data = pick(req.body, EDITABLE_FIELDS);
  const task = await Task.create({ ...data, owner: req.user.id }); // owner comes from the token, never from the body

  res.status(201).json({ status: "success", data: { task } });
});

// GET /tasks  (optional filter: ?completed=true|false)
exports.getMyTasks = catchAsync(async (req, res) => {
  const filter = { owner: req.user.id };

  if (req.query.completed !== undefined) {
    if (req.query.completed !== "true" && req.query.completed !== "false") {
      throw new AppError("Query parameter completed must be true or false.", 400);
    }
    filter.completed = req.query.completed === "true";
  }

  // _id breaks ties between tasks created in the same millisecond
  const tasks = await Task.find(filter).sort({ createdAt: -1, _id: -1 });

  res.status(200).json({ status: "success", results: tasks.length, data: { tasks } });
});

// GET /tasks/:id
exports.getTask = catchAsync(async (req, res) => {
  const task = await Task.findOne(ownTask(req));
  if (!task) throw new AppError("Task not found.", 404);

  res.status(200).json({ status: "success", data: { task } });
});

// PATCH /tasks/:id
exports.updateTask = catchAsync(async (req, res) => {
  const changes = pick(req.body, EDITABLE_FIELDS);
  if (Object.keys(changes).length === 0) {
    throw new AppError(`Provide at least one field to update: ${EDITABLE_FIELDS.join(", ")}.`, 400);
  }

  const task = await Task.findOneAndUpdate(ownTask(req), changes, {
    returnDocument: "after", // returns the updated task
    runValidators: true, // schema rules also apply to updates
  });
  if (!task) throw new AppError("Task not found.", 404);

  res.status(200).json({ status: "success", data: { task } });
});

// DELETE /tasks/:id
exports.deleteTask = catchAsync(async (req, res) => {
  const task = await Task.findOneAndDelete(ownTask(req));
  if (!task) throw new AppError("Task not found.", 404);

  res.status(204).send();
});

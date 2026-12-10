const express = require("express");
const taskController = require("../controllers/taskController");
const verifyToken = require("../middleware/verifyToken");
const validateObjectId = require("../middleware/validateObjectId");

const router = express.Router();

// Every task route is private
router.use(verifyToken);

router.route("/").post(taskController.createTask).get(taskController.getMyTasks);

router
  .route("/:id")
  .all(validateObjectId("id"))
  .get(taskController.getTask)
  .patch(taskController.updateTask)
  .delete(taskController.deleteTask);

module.exports = router;

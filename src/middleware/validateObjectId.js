const mongoose = require("mongoose");
const AppError = require("../utils/AppError");

// Rejects malformed ids (e.g. /tasks/123) with a 400 before querying the database
function validateObjectId(paramName = "id") {
  return (req, res, next) => {
    if (!mongoose.isValidObjectId(req.params[paramName])) {
      return next(new AppError(`Invalid ${paramName}: ${req.params[paramName]}`, 400));
    }
    next();
  };
}

module.exports = validateObjectId;

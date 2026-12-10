/**
 * Express 4 does not catch errors thrown in async handlers.
 * This wrapper sends any rejected promise to the error-handling middleware,
 * so the controllers do not need a try/catch each.
 */
const catchAsync = (fn) => (req, res, next) => {
  Promise.resolve()
    .then(() => fn(req, res, next))
    .catch(next);
};

module.exports = catchAsync;

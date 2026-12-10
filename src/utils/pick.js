/**
 * Keeps only the allowed fields of an object.
 * Used on req.body so a client cannot set fields like "owner" or "role"
 * (mass assignment).
 */
function pick(source = {}, allowedFields = []) {
  return allowedFields.reduce((result, field) => {
    if (Object.prototype.hasOwnProperty.call(source, field) && source[field] !== undefined) {
      result[field] = source[field];
    }
    return result;
  }, {});
}

module.exports = pick;

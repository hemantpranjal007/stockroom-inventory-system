import { badRequest } from "../utils/errors.js";

// validate({ body, query, params }) parses each part and exposes the result on req.valid.<part>.
// We never assign back to req.query: it is a getter-only property on newer Express/Node versions.
export const validate = (schemas) => (req, _res, next) => {
  req.valid = req.valid || {};
  for (const key of ["params", "query", "body"]) {
    if (!schemas[key]) continue;
    const r = schemas[key].safeParse(req[key]);
    if (!r.success) {
      const details = r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
      return next(badRequest("Validation failed", details));
    }
    req.valid[key] = r.data;
  }
  next();
};

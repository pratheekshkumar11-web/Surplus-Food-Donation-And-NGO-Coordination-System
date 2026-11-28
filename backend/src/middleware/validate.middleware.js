import { AppError } from "../utils/AppError.js";

function formatZodIssues(issues = [], source = "body") {
  return issues.map((issue) => {
    const fieldPath = issue.path?.length ? issue.path.join(".") : source;
    return {
      source,
      field: fieldPath,
      message: issue.message,
    };
  });
}

/**
 * Express middleware factory validating req.body, req.query, and/or req.params
 * against Zod schemas. Populates req.validated with parsed values.
 */
export function validateRequest(schemas = {}) {
  return (req, _res, next) => {
    const validationErrors = [];
    const validated = {};

    for (const part of ["params", "query", "body"]) {
      const schema = schemas[part];
      if (!schema) {
        continue;
      }

      const result = schema.safeParse(req[part] ?? {});
      if (!result.success) {
        validationErrors.push(...formatZodIssues(result.error.issues, part));
      } else {
        validated[part] = result.data;
        if (part === "body") {
          req.body = result.data;
        }
      }
    }

    if (validationErrors.length > 0) {
      return next(AppError.validationError(validationErrors));
    }

    req.validated = validated;
    return next();
  };
}

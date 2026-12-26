import { ApiError } from '../utils/ApiError.js';

/**
 * Validates request body, params, and/or query against Zod schemas.
 * Stores validated copies on `req.validated` to avoid mutating read-only
 * getters such as `req.query` in Express 5.
 */
export const validate = ({ body, params, query } = {}) => (req, _res, next) => {
  const issues = [];
  req.validated = req.validated || {};

  if (params) {
    const result = params.safeParse(req.params);
    if (!result.success) {
      issues.push(
        ...result.error.issues.map((i) => ({
          location: 'params',
          field: i.path.join('.'),
          message: i.message,
        }))
      );
    } else {
      req.validated.params = result.data;
    }
  }

  if (query) {
    const result = query.safeParse(req.query);
    if (!result.success) {
      issues.push(
        ...result.error.issues.map((i) => ({
          location: 'query',
          field: i.path.join('.'),
          message: i.message,
        }))
      );
    } else {
      req.validated.query = result.data;
    }
  }

  if (body) {
    const result = body.safeParse(req.body);
    if (!result.success) {
      issues.push(
        ...result.error.issues.map((i) => ({
          location: 'body',
          field: i.path.join('.'),
          message: i.message,
        }))
      );
    } else {
      req.validated.body = result.data;
      req.body = result.data;
    }
  }

  if (issues.length > 0) {
    return next(ApiError.badRequest('Request validation failed', issues));
  }

  return next();
};

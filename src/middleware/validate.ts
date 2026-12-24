import { NextFunction, Request, Response } from 'express';
import { ZodType } from 'zod';
import { AppError } from '../utils/errors';

interface ValidationSchemas {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

export function validate(schemas: ValidationSchemas) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (schemas.params) {
      const result = schemas.params.safeParse(req.params);
      if (!result.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Parameter URL tidak valid', result.error.issues);
      }
      req.params = result.data as Request['params'];
    }

    if (schemas.query) {
      const result = schemas.query.safeParse(req.query);
      if (!result.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Query parameter tidak valid', result.error.issues);
      }
      // Express 5 req.query is a getter that re-parses the URL on every access,
      // so store the coerced/defaulted query object on req.validatedQuery and res.locals.
      req.validatedQuery = result.data;
      res.locals.validatedQuery = result.data;
    }

    if (schemas.body) {
      const result = schemas.body.safeParse(req.body);
      if (!result.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Data request tidak valid', result.error.issues);
      }
      req.body = result.data;
    }

    next();
  };
}

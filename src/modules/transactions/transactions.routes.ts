import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import * as transactionsController from './transactions.controller';
import {
  createTransactionSchema,
  listTransactionsQuerySchema,
  transactionIdParamSchema,
} from './transactions.schema';

export const transactionsRouter = Router();

transactionsRouter.use(authenticate);

transactionsRouter.get(
  '/',
  validate({ query: listTransactionsQuerySchema }),
  transactionsController.list,
);
transactionsRouter.post(
  '/',
  validate({ body: createTransactionSchema }),
  transactionsController.create,
);
transactionsRouter.delete(
  '/:id',
  validate({ params: transactionIdParamSchema }),
  transactionsController.remove,
);

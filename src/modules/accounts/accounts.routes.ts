import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import * as accountsController from './accounts.controller';
import {
  accountIdParamSchema,
  createAccountSchema,
  updateAccountSchema,
} from './accounts.schema';

export const accountsRouter = Router();

accountsRouter.use(authenticate);

accountsRouter.get('/summary', accountsController.summary);
accountsRouter.get('/', accountsController.list);
accountsRouter.post('/', validate({ body: createAccountSchema }), accountsController.create);
accountsRouter.get('/:id', validate({ params: accountIdParamSchema }), accountsController.getById);
accountsRouter.patch(
  '/:id',
  validate({ params: accountIdParamSchema, body: updateAccountSchema }),
  accountsController.update,
);
accountsRouter.delete('/:id', validate({ params: accountIdParamSchema }), accountsController.remove);

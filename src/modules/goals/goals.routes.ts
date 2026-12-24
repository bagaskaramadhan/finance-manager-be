import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import * as goalsController from './goals.controller';
import {
  contributeGoalSchema,
  createGoalSchema,
  goalIdParamSchema,
  updateGoalSchema,
} from './goals.schema';

export const goalsRouter = Router();

goalsRouter.use(authenticate);

goalsRouter.get('/', goalsController.list);
goalsRouter.post('/', validate({ body: createGoalSchema }), goalsController.create);
goalsRouter.get('/:id', validate({ params: goalIdParamSchema }), goalsController.getById);
goalsRouter.patch(
  '/:id',
  validate({ params: goalIdParamSchema, body: updateGoalSchema }),
  goalsController.update,
);
goalsRouter.delete('/:id', validate({ params: goalIdParamSchema }), goalsController.remove);
goalsRouter.post(
  '/:id/contribute',
  validate({ params: goalIdParamSchema, body: contributeGoalSchema }),
  goalsController.contribute,
);

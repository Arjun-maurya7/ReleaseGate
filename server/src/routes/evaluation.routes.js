import { Router } from 'express';
import {
  getEvaluationById,
  listEvaluations,
  runEvaluation,
} from '../controllers/evaluation.controller.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { idParamSchema } from '../validators/common.validator.js';
import { deploymentIdParamSchema } from '../validators/metric.validator.js';
import {
  listEvaluationsQuerySchema,
  runEvaluationBodySchema,
} from '../validators/evaluation.validator.js';

const router = Router();

router.use(authenticate);

router.post(
  '/:deploymentId/run',
  validate({ params: deploymentIdParamSchema, body: runEvaluationBodySchema }),
  runEvaluation
);
router.get('/', validate({ query: listEvaluationsQuerySchema }), listEvaluations);
router.get('/:id', validate({ params: idParamSchema }), getEvaluationById);

export default router;

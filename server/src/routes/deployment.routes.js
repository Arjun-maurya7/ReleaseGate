import { Router } from 'express';
import {
  createDeployment,
  getDeploymentById,
  listDeployments,
  updateDeployment,
} from '../controllers/deployment.controller.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { idParamSchema } from '../validators/common.validator.js';
import {
  createDeploymentSchema,
  listDeploymentsQuerySchema,
  updateDeploymentSchema,
} from '../validators/deployment.validator.js';

const router = Router();

router.use(authenticate);

router.get('/', validate({ query: listDeploymentsQuerySchema }), listDeployments);
router.post('/', validate({ body: createDeploymentSchema }), createDeployment);
router.get('/:id', validate({ params: idParamSchema }), getDeploymentById);
router.put(
  '/:id',
  validate({ params: idParamSchema, body: updateDeploymentSchema }),
  updateDeployment
);

export default router;

import { Router } from 'express';
import {
  createPolicy,
  deletePolicy,
  getPolicyById,
  listPolicies,
  updatePolicy,
} from '../controllers/policy.controller.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { idParamSchema } from '../validators/common.validator.js';
import {
  createPolicySchema,
  listPoliciesQuerySchema,
  updatePolicySchema,
} from '../validators/policy.validator.js';

const router = Router();

router.use(authenticate);

router.get('/', validate({ query: listPoliciesQuerySchema }), listPolicies);
router.post('/', validate({ body: createPolicySchema }), createPolicy);
router.get('/:id', validate({ params: idParamSchema }), getPolicyById);
router.put(
  '/:id',
  validate({ params: idParamSchema, body: updatePolicySchema }),
  updatePolicy
);
router.delete('/:id', validate({ params: idParamSchema }), deletePolicy);

export default router;

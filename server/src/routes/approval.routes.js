import { Router } from 'express';
import {
  createApproval,
  listApprovals,
} from '../controllers/approval.controller.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  createApprovalSchema,
  listApprovalsQuerySchema,
} from '../validators/approval.validator.js';

const router = Router();

router.use(authenticate);

router.get('/', validate({ query: listApprovalsQuerySchema }), listApprovals);
router.post('/', validate({ body: createApprovalSchema }), createApproval);

export default router;

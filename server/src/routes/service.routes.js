import { Router } from 'express';
import {
  deleteService,
  getServiceById,
  updateService,
} from '../controllers/service.controller.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { idParamSchema } from '../validators/common.validator.js';
import { updateServiceSchema } from '../validators/service.validator.js';

const router = Router();

router.use(authenticate);

router.get('/:id', validate({ params: idParamSchema }), getServiceById);
router.put(
  '/:id',
  validate({ params: idParamSchema, body: updateServiceSchema }),
  updateService
);
router.delete('/:id', validate({ params: idParamSchema }), deleteService);

export default router;

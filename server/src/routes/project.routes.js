import { Router } from 'express';
import {
  createProject,
  deleteProject,
  getProjectById,
  listProjects,
  updateProject,
} from '../controllers/project.controller.js';
import {
  createService,
  listProjectServices,
} from '../controllers/service.controller.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  idParamSchema,
  paginationQuerySchema,
  projectIdParamSchema,
} from '../validators/common.validator.js';
import {
  createProjectSchema,
  updateProjectSchema,
} from '../validators/project.validator.js';
import { createServiceSchema } from '../validators/service.validator.js';

const router = Router();

router.use(authenticate);

router.get('/', validate({ query: paginationQuerySchema }), listProjects);
router.post('/', validate({ body: createProjectSchema }), createProject);
router.get('/:id', validate({ params: idParamSchema }), getProjectById);
router.put(
  '/:id',
  validate({ params: idParamSchema, body: updateProjectSchema }),
  updateProject
);
router.delete('/:id', validate({ params: idParamSchema }), deleteProject);

// Nested project services routes
router.get(
  '/:projectId/services',
  validate({ params: projectIdParamSchema }),
  listProjectServices
);
router.post(
  '/:projectId/services',
  validate({ params: projectIdParamSchema, body: createServiceSchema }),
  createService
);

export default router;

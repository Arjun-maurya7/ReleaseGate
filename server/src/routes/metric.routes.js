import { Router } from 'express';
import {
  getDeploymentMetrics,
  getDeploymentMetricsAggregate,
  ingestMetrics,
  uploadMetrics,
} from '../controllers/metric.controller.js';
import { authenticate } from '../middleware/auth.js';
import { uploadMetricsFile } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import {
  aggregateMetricsQuerySchema,
  deploymentIdParamSchema,
  ingestMetricsBodySchema,
  listMetricsQuerySchema,
} from '../validators/metric.validator.js';

const router = Router();

router.use(authenticate);

router.post('/ingest', validate({ body: ingestMetricsBodySchema }), ingestMetrics);
router.post('/upload', uploadMetricsFile, uploadMetrics);
router.get(
  '/:deploymentId/aggregate',
  validate({ params: deploymentIdParamSchema, query: aggregateMetricsQuerySchema }),
  getDeploymentMetricsAggregate
);
router.get(
  '/:deploymentId',
  validate({ params: deploymentIdParamSchema, query: listMetricsQuerySchema }),
  getDeploymentMetrics
);

export default router;

import { Router } from 'express';
import { getDatabaseStatus } from '../config/db.js';
import env from '../config/env.js';

const router = Router();

router.get('/', (_req, res) => {
  const db = getDatabaseStatus();
  const isHealthy = db.readyState === 1;

  res.status(isHealthy ? 200 : 503).json({
    success: isHealthy,
    service: 'ReleaseGate API',
    status: isHealthy ? 'healthy' : 'degraded',
    environment: env.nodeEnv,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    database: db,
  });
});

export default router;

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import swaggerUi from 'swagger-ui-express';
import env from './config/env.js';
import { openApiSpec } from './config/swagger.js';
import healthRoutes from './routes/health.routes.js';
import authRoutes from './routes/auth.routes.js';
import projectRoutes from './routes/project.routes.js';
import serviceRoutes from './routes/service.routes.js';
import deploymentRoutes from './routes/deployment.routes.js';
import metricRoutes from './routes/metric.routes.js';
import policyRoutes from './routes/policy.routes.js';
import evaluationRoutes from './routes/evaluation.routes.js';
import approvalRoutes from './routes/approval.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

const app = express();

// Security & HTTP middleware
app.use(helmet());
const allowedOrigins = (env.clientOrigin || '')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.length === 0) return callback(null, true);
      const normalized = origin.replace(/\/+$/, '');
      if (allowedOrigins.includes(normalized)) return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
  })
);

if (!env.isTest) {
  app.use(morgan(env.isProduction ? 'combined' : 'dev'));
}

app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));

// OpenAPI / Swagger documentation
app.get('/api/docs/openapi.json', (_req, res) => {
  res.json(openApiSpec);
});
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

// Health check & API routes
app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/services', serviceRoutes);
app.use('/api/deployments', deploymentRoutes);
app.use('/api/metrics', metricRoutes);
app.use('/api/policies', policyRoutes);
app.use('/api/evaluations', evaluationRoutes);
app.use('/api/approvals', approvalRoutes);
app.use('/api/dashboard', dashboardRoutes);

// Root metadata route
app.get('/', (_req, res) => {
  res.json({
    success: true,
    name: 'ReleaseGate API',
    description: 'Evidence-Based Software Release Verification Platform',
    health: '/api/health',
  });
});

// 404 & centralized error handling
app.use(notFoundHandler);
app.use(errorHandler);

export default app;

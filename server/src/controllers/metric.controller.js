import mongoose from 'mongoose';
import { Deployment, Metric } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { parseMetricsUploadBuffer } from '../utils/metricsParser.js';
import {
  MAX_BATCH_SAMPLES,
  metricSampleSchema,
} from '../validators/metric.validator.js';

const buildDuplicateKey = (deploymentId, serviceName, timestamp, endpoint) =>
  `${deploymentId}|${serviceName}|${timestamp.toISOString()}|${endpoint ?? ''}`;

const resolveOwnedDeployment = async (deploymentId, userId) => {
  if (!deploymentId || !mongoose.Types.ObjectId.isValid(deploymentId)) {
    throw ApiError.badRequest('A valid deploymentId is required');
  }
  const deployment = await Deployment.findById(deploymentId);
  if (!deployment) {
    throw ApiError.notFound('Referenced deployment not found');
  }
  if (!deployment.ownerId.equals(userId)) {
    throw ApiError.forbidden('You do not have access to this deployment');
  }
  return deployment;
};

/**
 * Validates every row independently, checks deployment/service consistency,
 * rejects in-batch and database duplicates, and persists all-or-nothing.
 */
const validateAndPersistBatch = async ({
  rows,
  defaultDeploymentId,
  source,
  userId,
}) => {
  if (rows.length > MAX_BATCH_SAMPLES) {
    throw ApiError.badRequest(
      `Batch contains ${rows.length} samples, exceeding the maximum limit of ${MAX_BATCH_SAMPLES}`
    );
  }

  // Determine target deploymentId (either explicit default or from rows)
  const targetDeploymentId =
    defaultDeploymentId || rows.find((r) => r.raw?.deploymentId)?.raw?.deploymentId;

  const deployment = await resolveOwnedDeployment(targetDeploymentId, userId);

  const rowErrors = [];
  const validDocs = [];
  const seenKeys = new Map();

  for (const { rowNumber, raw } of rows) {
    const parsed = metricSampleSchema.safeParse(raw);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        rowErrors.push({
          row: rowNumber,
          field: issue.path.join('.') || 'sample',
          message: issue.message,
        });
      }
      continue;
    }

    const sample = parsed.data;

    // Ensure row-level deploymentId (if present) matches target deployment
    if (sample.deploymentId && sample.deploymentId !== deployment._id.toString()) {
      rowErrors.push({
        row: rowNumber,
        field: 'deploymentId',
        message: `Sample deploymentId '${sample.deploymentId}' does not match target deployment '${deployment._id}'`,
      });
      continue;
    }

    // Ensure serviceName (if present) matches the deployment's service
    const resolvedServiceName = sample.serviceName || deployment.serviceName;
    if (resolvedServiceName !== deployment.serviceName) {
      rowErrors.push({
        row: rowNumber,
        field: 'serviceName',
        message: `Sample serviceName '${resolvedServiceName}' does not match deployment service '${deployment.serviceName}'`,
      });
      continue;
    }

    const dupKey = buildDuplicateKey(
      deployment._id.toString(),
      resolvedServiceName,
      sample.timestamp,
      sample.endpoint
    );

    if (seenKeys.has(dupKey)) {
      rowErrors.push({
        row: rowNumber,
        field: 'timestamp',
        message: `Duplicate sample in batch (matches row ${seenKeys.get(dupKey)}) for deploymentId/serviceName/timestamp/endpoint`,
      });
      continue;
    }
    seenKeys.set(dupKey, rowNumber);

    validDocs.push({
      rowNumber,
      doc: {
        deploymentId: deployment._id,
        ownerId: userId,
        serviceName: resolvedServiceName,
        timestamp: sample.timestamp,
        latencyMs: sample.latencyMs,
        errorRate: sample.errorRate,
        cpuUsage: sample.cpuUsage,
        memoryUsage: sample.memoryUsage,
        throughput: sample.throughput,
        requestCount: sample.requestCount,
        endpoint: sample.endpoint,
        source,
        isDemo: deployment.isDemo,
      },
    });
  }

  // All-or-nothing validation: never silently drop invalid rows
  if (rowErrors.length > 0) {
    throw ApiError.badRequest(
      `Batch rejected: ${rowErrors.length} validation error(s) found. No samples were saved.`,
      rowErrors
    );
  }

  // Check for existing duplicate samples in MongoDB before bulk insert
  const timestamps = validDocs.map((item) => item.doc.timestamp);
  const existingSamples = await Metric.find({
    deploymentId: deployment._id,
    serviceName: deployment.serviceName,
    timestamp: { $in: timestamps },
  }).select('deploymentId serviceName timestamp endpoint');

  if (existingSamples.length > 0) {
    const existingKeys = new Set(
      existingSamples.map((m) =>
        buildDuplicateKey(
          m.deploymentId.toString(),
          m.serviceName,
          m.timestamp,
          m.endpoint
        )
      )
    );

    const conflicts = validDocs
      .filter(({ doc }) =>
        existingKeys.has(
          buildDuplicateKey(
            doc.deploymentId.toString(),
            doc.serviceName,
            doc.timestamp,
            doc.endpoint
          )
        )
      )
      .map(({ rowNumber, doc }) => ({
        row: rowNumber,
        field: 'timestamp',
        message: `Sample at ${doc.timestamp.toISOString()} already exists for service '${doc.serviceName}'`,
      }));

    if (conflicts.length > 0) {
      throw ApiError.conflict(
        `Batch rejected: ${conflicts.length} duplicate sample(s) already exist in the database. No samples were saved.`,
        conflicts
      );
    }
  }

  const inserted = await Metric.insertMany(
    validDocs.map((item) => item.doc),
    { ordered: true }
  );

  return {
    deploymentId: deployment._id,
    serviceName: deployment.serviceName,
    source,
    insertedCount: inserted.length,
    samples: inserted,
  };
};

export const ingestMetrics = asyncHandler(async (req, res) => {
  const { deploymentId, samples } = req.body;
  const rows = samples.map((raw, idx) => ({ rowNumber: idx + 1, raw }));

  const result = await validateAndPersistBatch({
    rows,
    defaultDeploymentId: deploymentId,
    source: 'api',
    userId: req.user._id,
  });

  res.status(201).json({
    success: true,
    data: {
      deploymentId: result.deploymentId,
      serviceName: result.serviceName,
      source: result.source,
      insertedCount: result.insertedCount,
    },
  });
});

export const uploadMetrics = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw ApiError.badRequest('A CSV or JSON file must be attached under field "file"');
  }

  const { source, rows } = parseMetricsUploadBuffer(req.file);
  const defaultDeploymentId = req.body?.deploymentId || undefined;

  const result = await validateAndPersistBatch({
    rows,
    defaultDeploymentId,
    source,
    userId: req.user._id,
  });

  res.status(201).json({
    success: true,
    data: {
      deploymentId: result.deploymentId,
      serviceName: result.serviceName,
      source: result.source,
      insertedCount: result.insertedCount,
    },
  });
});

export const getDeploymentMetrics = asyncHandler(async (req, res) => {
  const { deploymentId } = req.validated.params;
  const { page, limit, from, to, serviceName } = req.validated.query;

  const deployment = await resolveOwnedDeployment(deploymentId, req.user._id);

  if (from && to && from > to) {
    throw ApiError.badRequest('"from" timestamp must be before or equal to "to" timestamp');
  }

  const filter = {
    deploymentId: deployment._id,
    ownerId: req.user._id,
  };
  if (serviceName) {
    filter.serviceName = serviceName;
  }
  if (from || to) {
    filter.timestamp = {};
    if (from) filter.timestamp.$gte = from;
    if (to) filter.timestamp.$lte = to;
  }

  const [metrics, total] = await Promise.all([
    Metric.find(filter)
      .sort({ timestamp: 1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Metric.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    data: metrics,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit) || 1,
    },
  });
});

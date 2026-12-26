import mongoose from 'mongoose';
import { ENVIRONMENTS } from './Project.js';

export const POLICY_METRICS = [
  'avgLatency',
  'p50Latency',
  'p95Latency',
  'p99Latency',
  'errorRate',
  'avgCpuUsage',
  'maxCpuUsage',
  'avgMemoryUsage',
  'maxMemoryUsage',
  'avgThroughput',
  // Convenience aliases mapped cleanly in policy.service.js
  'latencyP95',
  'latencyP99',
  'cpuUsage',
  'memoryUsage',
  'throughput',
];

export const POLICY_OPERATORS = [
  'lessThan',
  'lessThanOrEqual',
  'greaterThan',
  'greaterThanOrEqual',
];

export const POLICY_SEVERITIES = ['critical', 'warning'];

export const WARNING_BEHAVIORS = ['hold', 'promote_with_warning'];

const conditionSchema = new mongoose.Schema(
  {
    metric: {
      type: String,
      required: [true, 'Condition metric is required'],
      enum: POLICY_METRICS,
    },
    operator: {
      type: String,
      required: [true, 'Condition operator is required'],
      enum: POLICY_OPERATORS,
    },
    threshold: {
      type: Number,
      required: [true, 'Condition threshold is required'],
      validate: {
        validator: (value) => Number.isFinite(value),
        message: 'Threshold must be a finite number',
      },
    },
    severity: {
      type: String,
      required: [true, 'Condition severity is required'],
      enum: POLICY_SEVERITIES,
    },
  },
  { _id: false }
);

const regressionThresholdsSchema = new mongoose.Schema(
  {
    avgLatency: { type: Number, default: 25, min: 0 },
    p95Latency: { type: Number, default: 30, min: 0 },
    p99Latency: { type: Number, default: 35, min: 0 },
    errorRate: { type: Number, default: 20, min: 0 },
    avgCpuUsage: { type: Number, default: 25, min: 0 },
    avgMemoryUsage: { type: Number, default: 20, min: 0 },
    avgThroughput: { type: Number, default: 20, min: 0 },
  },
  { _id: false }
);

const policyHistoryEntrySchema = new mongoose.Schema(
  {
    version: { type: Number, required: true },
    name: { type: String, required: true },
    description: { type: String, default: '' },
    environment: { type: String, required: true },
    warningBehavior: { type: String, required: true },
    minSampleCount: { type: Number, required: true },
    windowMinutes: { type: Number, required: true },
    regressionThresholds: { type: mongoose.Schema.Types.Mixed, required: true },
    conditions: { type: [conditionSchema], required: true },
    active: { type: Boolean, required: true, default: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    savedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const releasePolicySchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Policy owner is required'],
    },
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      default: null,
    },
    name: {
      type: String,
      required: [true, 'Policy name is required'],
      trim: true,
      minlength: [2, 'Policy name must be at least 2 characters'],
      maxlength: [100, 'Policy name cannot exceed 100 characters'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [500, 'Description cannot exceed 500 characters'],
      default: '',
    },
    environment: {
      type: String,
      required: [true, 'Policy environment is required'],
      enum: ENVIRONMENTS,
    },
    version: {
      type: Number,
      default: 1,
      min: [1, 'Policy version must be at least 1'],
    },
    warningBehavior: {
      type: String,
      enum: WARNING_BEHAVIORS,
      default: 'hold',
    },
    minSampleCount: {
      type: Number,
      default: 10,
      min: [1, 'minSampleCount must be at least 1'],
      max: [10000, 'minSampleCount cannot exceed 10000'],
    },
    // Equivalent observation window duration applied identically to baseline & current deployments
    windowMinutes: {
      type: Number,
      default: 15,
      min: [1, 'windowMinutes must be at least 1'],
      max: [1440, 'windowMinutes cannot exceed 1440'],
    },
    regressionThresholds: {
      type: regressionThresholdsSchema,
      default: () => ({}),
    },
    conditions: {
      type: [conditionSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Policy must include at least one condition',
      },
    },
    active: {
      type: Boolean,
      default: true,
    },
    history: {
      type: [policyHistoryEntrySchema],
      default: [],
    },
    isDemo: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        delete ret.__v;
        return ret;
      },
    },
  }
);

releasePolicySchema.index({ ownerId: 1, environment: 1, active: 1 });
releasePolicySchema.index({ projectId: 1, environment: 1, active: 1 });
// RG-06: Enforce at most one active policy per (ownerId, projectId, environment) scope
releasePolicySchema.index(
  { ownerId: 1, projectId: 1, environment: 1 },
  {
    unique: true,
    partialFilterExpression: { active: true },
    name: 'unique_active_policy_per_scope',
  }
);

export const ReleasePolicy =
  mongoose.models.ReleasePolicy || mongoose.model('ReleasePolicy', releasePolicySchema);

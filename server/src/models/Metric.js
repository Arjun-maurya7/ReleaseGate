import mongoose from 'mongoose';

export const METRIC_SOURCES = ['api', 'csv', 'json', 'seed'];

const metricSchema = new mongoose.Schema(
  {
    deploymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Deployment',
      required: [true, 'Deployment ID is required'],
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Owner ID is required'],
    },
    serviceName: {
      type: String,
      required: [true, 'Service name is required'],
      trim: true,
      maxlength: [80, 'Service name cannot exceed 80 characters'],
    },
    timestamp: {
      type: Date,
      required: [true, 'Metric timestamp is required'],
    },
    latencyMs: {
      type: Number,
      required: [true, 'latencyMs is required'],
      min: [0, 'latencyMs cannot be negative'],
    },
    errorRate: {
      type: Number,
      required: [true, 'errorRate is required'],
      min: [0, 'errorRate cannot be below 0'],
      max: [100, 'errorRate cannot exceed 100'],
    },
    cpuUsage: {
      type: Number,
      required: [true, 'cpuUsage is required'],
      min: [0, 'cpuUsage cannot be below 0'],
      max: [100, 'cpuUsage cannot exceed 100'],
    },
    memoryUsage: {
      type: Number,
      required: [true, 'memoryUsage is required'],
      min: [0, 'memoryUsage cannot be below 0'],
      max: [100, 'memoryUsage cannot exceed 100'],
    },
    throughput: {
      type: Number,
      required: [true, 'throughput is required'],
      min: [0, 'throughput cannot be negative'],
    },
    // Optional request count enables weighted error rate aggregation across samples
    requestCount: {
      type: Number,
      min: [0, 'requestCount cannot be negative'],
      validate: {
        validator: (value) => value === null || value === undefined || Number.isInteger(value),
        message: 'requestCount must be a non-negative integer',
      },
      default: null,
    },
    endpoint: {
      type: String,
      trim: true,
      maxlength: [200, 'Endpoint cannot exceed 200 characters'],
      default: null,
    },
    source: {
      type: String,
      enum: METRIC_SOURCES,
      default: 'api',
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

metricSchema.index({ deploymentId: 1, timestamp: 1 });
// Prevents accidental duplicate metric samples for the same deployment/service/timestamp/endpoint
metricSchema.index(
  { deploymentId: 1, serviceName: 1, timestamp: 1, endpoint: 1 },
  { unique: true }
);
metricSchema.index({ ownerId: 1, timestamp: -1 });

export const Metric = mongoose.models.Metric || mongoose.model('Metric', metricSchema);

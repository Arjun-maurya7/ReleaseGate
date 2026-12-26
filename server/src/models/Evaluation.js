import mongoose from 'mongoose';

export const RELEASE_DECISIONS = ['PROMOTE', 'HOLD', 'REJECT'];

const observationWindowSchema = new mongoose.Schema(
  {
    durationMinutes: { type: Number, required: true, min: 1 },
    baselineStart: { type: Date, default: null },
    baselineEnd: { type: Date, default: null },
    currentStart: { type: Date, default: null },
    currentEnd: { type: Date, default: null },
  },
  { _id: false }
);

const comparisonItemSchema = new mongoose.Schema(
  {
    metric: { type: String, required: true },
    direction: { type: String, enum: ['lower_is_better', 'higher_is_better'], required: true },
    baselineValue: { type: Number, default: null },
    currentValue: { type: Number, default: null },
    absoluteDiff: { type: Number, default: null },
    percentageChange: { type: Number, default: null },
    comparisonMethod: {
      type: String,
      enum: ['percentage_change', 'absolute_and_policy_threshold', 'missing_value'],
      required: true,
    },
    note: { type: String, default: '' },
  },
  { _id: false }
);

const regressionResultSchema = new mongoose.Schema(
  {
    metric: { type: String, required: true },
    direction: { type: String, enum: ['lower_is_better', 'higher_is_better'], required: true },
    baselineValue: { type: Number, default: null },
    currentValue: { type: Number, default: null },
    absoluteDiff: { type: Number, default: null },
    changePercentage: { type: Number, default: null },
    threshold: { type: Number, default: null },
    evaluationMode: {
      type: String,
      enum: ['percentage_change', 'absolute_threshold_zero_baseline', 'insufficient_data'],
      default: 'percentage_change',
    },
    regressionDetected: { type: Boolean, required: true },
    explanation: { type: String, required: true },
  },
  { _id: false }
);

const policyResultSchema = new mongoose.Schema(
  {
    metric: { type: String, required: true },
    resolvedMetric: { type: String, required: true },
    operator: { type: String, required: true },
    threshold: { type: Number, required: true },
    severity: { type: String, enum: ['critical', 'warning'], required: true },
    actualValue: { type: Number, default: null },
    passed: { type: Boolean, required: true },
    reason: { type: String, required: true },
  },
  { _id: false }
);

const evaluationSchema = new mongoose.Schema(
  {
    deploymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Deployment',
      required: [true, 'Deployment ID is required'],
    },
    baselineDeploymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Deployment',
      default: null,
    },
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      required: [true, 'Project ID is required'],
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Owner ID is required'],
    },
    policyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ReleasePolicy',
      default: null,
    },
    policyVersion: {
      type: Number,
      default: null,
    },
    // Immutable snapshot of the exact policy rules used during this evaluation
    policySnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    observationWindow: {
      type: observationWindowSchema,
      required: true,
    },
    minSampleCount: {
      type: Number,
      required: true,
      min: 1,
    },
    // Immutable snapshot of aggregated baseline & current metrics
    metricsSnapshot: {
      current: { type: mongoose.Schema.Types.Mixed, default: null },
      baseline: { type: mongoose.Schema.Types.Mixed, default: null },
      currentSampleCount: { type: Number, default: 0 },
      baselineSampleCount: { type: Number, default: 0 },
    },
    comparison: {
      type: [comparisonItemSchema],
      default: [],
    },
    regressionResults: {
      type: [regressionResultSchema],
      default: [],
    },
    policyResults: {
      type: [policyResultSchema],
      default: [],
    },
    decision: {
      type: String,
      required: true,
      enum: RELEASE_DECISIONS,
    },
    decisionReason: {
      type: String,
      required: true,
    },
    warnings: {
      type: [String],
      default: [],
    },
    triggeredBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    evaluatedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    isImmutable: {
      type: Boolean,
      default: true,
      immutable: true,
    },
    isDemo: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    toJSON: {
      transform: (_doc, ret) => {
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Protect historical evaluation evidence from document-save AND query-based mutation (RG-09)
evaluationSchema.pre('save', function protectImmutability(next) {
  if (!this.isNew) {
    return next(new Error('Evaluation records are immutable and cannot be modified'));
  }
  return next();
});

const BLOCKED_UPDATE_OPS = [
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'replaceOne',
  'findOneAndReplace',
];
for (const op of BLOCKED_UPDATE_OPS) {
  evaluationSchema.pre(op, function blockEvaluationUpdate(next) {
    next(new Error(`Evaluation records are immutable: '${op}' is prohibited`));
  });
}

const BLOCKED_DELETE_OPS = ['deleteOne', 'deleteMany', 'findOneAndDelete'];
for (const op of BLOCKED_DELETE_OPS) {
  evaluationSchema.pre(op, function blockEvaluationDelete(next) {
    // Allow explicit internal cascade cleanup (e.g., project deletion or test reset)
    if (this.getOptions()?.allowCascadeDelete === true) {
      return next();
    }
    return next(
      new Error(`Evaluation records are immutable audit evidence: '${op}' is prohibited`)
    );
  });
}

evaluationSchema.index({ deploymentId: 1, evaluatedAt: -1 });
evaluationSchema.index({ projectId: 1, decision: 1, evaluatedAt: -1 });
evaluationSchema.index({ ownerId: 1, evaluatedAt: -1 });

export const Evaluation =
  mongoose.models.Evaluation || mongoose.model('Evaluation', evaluationSchema);

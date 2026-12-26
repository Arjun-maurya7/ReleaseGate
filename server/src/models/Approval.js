import mongoose from 'mongoose';
import { RELEASE_DECISIONS } from './Evaluation.js';
import { USER_ROLES } from './User.js';

export const APPROVAL_ACTIONS = ['approved', 'rejected', 'override_approved'];

const auditEntrySchema = new mongoose.Schema(
  {
    event: { type: String, required: true, trim: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    actorName: { type: String, required: true, trim: true },
    actorRole: { type: String, enum: USER_ROLES, required: true },
    note: { type: String, default: '', trim: true },
    timestamp: { type: Date, default: Date.now, immutable: true },
  },
  { _id: false }
);

const approvalSchema = new mongoose.Schema(
  {
    evaluationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Evaluation',
      required: [true, 'Evaluation ID is required'],
    },
    deploymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Deployment',
      required: [true, 'Deployment ID is required'],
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
    reviewerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Reviewer ID is required'],
    },
    reviewerName: {
      type: String,
      required: [true, 'Reviewer name is required'],
      trim: true,
    },
    reviewerRole: {
      type: String,
      enum: USER_ROLES,
      required: [true, 'Reviewer role is required'],
    },
    decisionAtReview: {
      type: String,
      enum: RELEASE_DECISIONS,
      required: [true, 'Evaluation decision at review time is required'],
    },
    action: {
      type: String,
      enum: APPROVAL_ACTIONS,
      required: [true, 'Approval action is required'],
    },
    comment: {
      type: String,
      required: [true, 'Reviewer comment is required'],
      trim: true,
      minlength: [3, 'Comment must be at least 3 characters'],
      maxlength: [1000, 'Comment cannot exceed 1000 characters'],
    },
    isOverride: {
      type: Boolean,
      default: false,
    },
    overrideJustification: {
      type: String,
      trim: true,
      maxlength: [1500, 'Override justification cannot exceed 1500 characters'],
      default: null,
    },
    auditLog: {
      type: [auditEntrySchema],
      default: [],
    },
    decidedAt: {
      type: Date,
      required: true,
      default: Date.now,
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

// Enforce override justification and audit trail invariants at the schema level
approvalSchema.pre('validate', function enforceApprovalRules(next) {
  if (this.action === 'override_approved' || this.isOverride) {
    this.isOverride = true;
    if (
      !this.overrideJustification ||
      this.overrideJustification.trim().length < 10
    ) {
      this.invalidate(
        'overrideJustification',
        'Override approvals require a justification comment of at least 10 characters'
      );
    }
    if (!['admin', 'reviewer'].includes(this.reviewerRole)) {
      this.invalidate(
        'reviewerRole',
        'Only admin or reviewer roles are authorized to perform release overrides'
      );
    }
  }

  if (this.decisionAtReview === 'REJECT' && this.action === 'approved') {
    this.invalidate(
      'action',
      'A REJECT evaluation cannot be normally approved; use override_approved with mandatory justification'
    );
  }

  next();
});

approvalSchema.pre('save', function protectApprovalImmutability(next) {
  if (!this.isNew) {
    return next(new Error('Approval records are immutable audit entries'));
  }
  return next();
});

approvalSchema.index({ evaluationId: 1, decidedAt: -1 });
approvalSchema.index({ deploymentId: 1, decidedAt: -1 });
approvalSchema.index({ projectId: 1, decidedAt: -1 });
approvalSchema.index({ reviewerId: 1, decidedAt: -1 });

export const Approval = mongoose.models.Approval || mongoose.model('Approval', approvalSchema);

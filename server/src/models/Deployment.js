import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { ENVIRONMENTS } from './Project.js';

export const DEPLOYMENT_STATUSES = ['pending', 'completed', 'failed'];

const generateDeploymentCode = () =>
  `DEP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

const deploymentSchema = new mongoose.Schema(
  {
    deploymentCode: {
      type: String,
      required: true,
      trim: true,
      default: generateDeploymentCode,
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
    serviceName: {
      type: String,
      required: [true, 'Service name is required'],
      trim: true,
      maxlength: [80, 'Service name cannot exceed 80 characters'],
    },
    version: {
      type: String,
      required: [true, 'Version is required'],
      trim: true,
      maxlength: [50, 'Version cannot exceed 50 characters'],
    },
    // Allows legitimate redeployments of the same version (e.g., retry or config roll)
    redeploymentNumber: {
      type: Number,
      default: 1,
      min: [1, 'Redeployment number must be at least 1'],
    },
    commitHash: {
      type: String,
      required: [true, 'Git commit hash is required'],
      trim: true,
      match: [/^[a-fA-F0-9]{7,40}$/, 'Commit hash must be a 7-40 character hex string'],
    },
    environment: {
      type: String,
      required: [true, 'Environment is required'],
      enum: ENVIRONMENTS,
    },
    deployedAt: {
      type: Date,
      required: [true, 'Deployment timestamp is required'],
      default: Date.now,
    },
    status: {
      type: String,
      enum: DEPLOYMENT_STATUSES,
      default: 'completed',
    },
    baselineDeploymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Deployment',
      default: null,
    },
    releaseNotes: {
      type: String,
      trim: true,
      maxlength: [500, 'Release notes cannot exceed 500 characters'],
      default: '',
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

deploymentSchema.index({ deploymentCode: 1 }, { unique: true });
// Enforces uniqueness per redeployment number while permitting legitimate
// redeployments of the same version when redeploymentNumber increments.
deploymentSchema.index(
  {
    projectId: 1,
    serviceName: 1,
    environment: 1,
    version: 1,
    redeploymentNumber: 1,
  },
  { unique: true, name: 'unique_deployment_version_redeployment' }
);
// Non-unique lookup index for listing redeployments of the same version chronologically
deploymentSchema.index({
  projectId: 1,
  serviceName: 1,
  environment: 1,
  version: 1,
  deployedAt: -1,
});
deploymentSchema.index({ projectId: 1, deployedAt: -1 });
deploymentSchema.index({ ownerId: 1, environment: 1, deployedAt: -1 });

export const Deployment =
  mongoose.models.Deployment || mongoose.model('Deployment', deploymentSchema);

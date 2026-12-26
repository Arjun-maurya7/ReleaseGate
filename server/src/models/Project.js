import mongoose from 'mongoose';

export const ENVIRONMENTS = ['development', 'staging', 'production'];

const projectSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Project owner is required'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Project name is required'],
      trim: true,
      minlength: [2, 'Project name must be at least 2 characters'],
      maxlength: [80, 'Project name cannot exceed 80 characters'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [500, 'Description cannot exceed 500 characters'],
      default: '',
    },
    environments: {
      type: [String],
      enum: ENVIRONMENTS,
      default: ['development', 'staging', 'production'],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Project must define at least one environment',
      },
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

projectSchema.index({ ownerId: 1, name: 1 }, { unique: true });
projectSchema.index({ ownerId: 1, createdAt: -1 });

export const Project = mongoose.models.Project || mongoose.model('Project', projectSchema);

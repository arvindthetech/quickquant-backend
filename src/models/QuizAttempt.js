import mongoose from 'mongoose';

const quizAttemptSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    clientId: {
      type: String,
      trim: true,
      maxlength: 80,
    },
    topicId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    topicTitle: {
      type: String,
      trim: true,
      maxlength: 120,
    },
    difficulty: {
      type: String,
      trim: true,
      maxlength: 40,
      default: 'default',
    },
    correct: {
      type: Number,
      required: true,
      min: 0,
      max: 500,
    },
    incorrect: {
      type: Number,
      required: true,
      min: 0,
      max: 500,
    },
    totalQuestions: {
      type: Number,
      required: true,
      min: 1,
      max: 500,
    },
    elapsedSeconds: {
      type: Number,
      required: true,
      min: 0,
      max: 86400,
    },
    attemptedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

quizAttemptSchema.index({ userId: 1, attemptedAt: -1 });
quizAttemptSchema.index({ attemptedAt: -1, topicId: 1 });
quizAttemptSchema.index(
  { userId: 1, clientId: 1 },
  { unique: true, partialFilterExpression: { clientId: { $type: 'string' } } }
);

export default mongoose.model('QuizAttempt', quizAttemptSchema);

import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    password: {
      type: String,
    },
    education: {
      type: String,
      trim: true,
      maxlength: 120,
    },
    targetExam: {
      type: String,
      trim: true,
      maxlength: 120,
    },
    avatar: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    googleId: {
      type: String,
      unique: true,
      sparse: true,
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
    verificationToken: {
      type: String,
    },
    resetPasswordToken: {
      type: String,
    },
    resetPasswordExpires: {
      type: Date,
    },
  },
  { timestamps: true }
);

// Single source of truth for password hashing (never hash manually in routes).
userSchema.pre('save', async function (next) {
  if (!this.isModified('password') || !this.password) return next();

  try {
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
    return next();
  } catch (error) {
    return next(error);
  }
});

userSchema.methods.comparePassword = async function (candidatePassword) {
  if (!this.password || !candidatePassword) return false;
  return bcrypt.compare(candidatePassword, this.password);
};

userSchema.methods.updatePassword = async function (newPassword) {
  this.password = newPassword;
  await this.save();
};

export const serializeUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  education: user.education || '',
  targetExam: user.targetExam || '',
  avatar: user.avatar || '',
  isVerified: Boolean(user.isVerified),
  createdAt: user.createdAt,
});

export default mongoose.model('User', userSchema);
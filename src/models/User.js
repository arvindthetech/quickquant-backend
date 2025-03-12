const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

// User Schema
const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      index: true, // Index for faster queries
    },
    password: {
      type: String,
    },
    education: {
      type: String,
      trim: true,
    },
    targetExam: {
      type: String,
      trim: true,
    },
    googleId: {
      type: String,
      unique: true,
      sparse: true, // Allows null values for non-Google users
    },
    isVerified: {
      type: Boolean,
      default: false, // Email verification status
    },
    verificationToken: {
      type: String, // Token for email verification
    },
    resetPasswordToken: {
      type: String, // Hashed token for password reset
    },
    resetPasswordExpires: {
      type: Date, // Expiry time for password reset token
    },
  },
  { timestamps: true } // Automatically handles createdAt & updatedAt
);

// Hash the password before saving
userSchema.pre("save", async function (next) {
  if (!this.isModified("password")) return next();

  try {
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
    next();
  } catch (error) {
    return next(error);
  }
});

// Compare the password
userSchema.methods.comparePassword = async function (candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.password);
};

// Update the password
userSchema.methods.updatePassword = async function (newPassword) {
  try {
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(newPassword, salt);
    await this.save();
  } catch (error) {
    throw error;
  }
};

// Hash the reset password token before saving
userSchema.methods.setResetPasswordToken = async function (token) {
  const salt = await bcrypt.genSalt(10);
  this.resetPasswordToken = await bcrypt.hash(token, salt);
  this.resetPasswordExpires = Date.now() + 3600000; // Token valid for 1 hour
  await this.save();
};

// Compare the reset token securely
userSchema.methods.compareResetToken = async function (candidateToken) {
  return await bcrypt.compare(candidateToken, this.resetPasswordToken);
};

module.exports = mongoose.model("User", userSchema);


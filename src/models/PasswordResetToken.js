const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const passwordResetTokenSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  token: {
    type: String,
    required: true,
    unique: true, // Ensure token uniqueness
  },
  createdAt: {
    type: Date,
    default: Date.now,
    expires: 3600, // TTL index: document expires after 1 hour
  },
});

// Ensure createdAt field has an index for TTL expiration
passwordResetTokenSchema.index({ createdAt: 1 }, { expireAfterSeconds: 3600 });

// Middleware to hash token before saving
passwordResetTokenSchema.pre("save", async function (next) {
  if (!this.isModified("token")) return next();

  try {
    const salt = await bcrypt.genSalt(10);
    this.token = await bcrypt.hash(this.token, salt);
    next();
  } catch (error) {
    next(error);
  }
});

// Method to compare tokens securely
passwordResetTokenSchema.methods.compareToken = async function (candidateToken) {
  return await bcrypt.compare(candidateToken, this.token);
};

module.exports = mongoose.model("PasswordResetToken", passwordResetTokenSchema);

/* const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const auth = require("../middleware/auth");

const router = express.Router();

// Signup Route
router.post("/signup", async (req, res) => {
  const { name, email, password } = req.body;

  console.log("Signup Request Received:", { name, email, password });

  try {
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ message: "User already exists. Please log in." });
    }

    const user = new User({ name, email, password }); // No manual hashing here
    await user.save();

    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, { expiresIn: "1h" });

    console.log("Signup Successful:", { userId: user._id, email });
    res.status(201).json({ message: "Signup successful!", token, user: { id: user._id, name, email } });
  } catch (error) {
    console.error("Signup Error:", error);
    res.status(500).json({ message: "Internal Server Error" });
  }
});

router.post("/login", async (req, res) => {
  const { email, password } = req.body;

  console.log("Login Request Received:", { email, password });

  try {
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    const isMatch = await user.comparePassword(password); //use the function in the model.
    console.log("Password Match:", isMatch);

    if (!isMatch) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, { expiresIn: "1h" });

    console.log("Login Successful:", { userId: user._id, email });
    res.status(200).json({ message: "Login successful!", token, user: { id: user._id, name: user.name, email } });
  } catch (error) {
    console.error("Login Error:", error);
    res.status(500).json({ message: "Internal Server Error" });
  }
});

router.get("/me", auth, async (req, res) => {
  console.log("Fetch User Details Request Received:", { userId: req.userId });

  try {
    const user = await User.findById(req.userId).select("-password");
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    console.log("User Details Fetched Successfully:", { userId: user._id, email: user.email });
    res.status(200).json(user);
  } catch (error) {
    console.error("Fetch User Details Error:", error);
    res.status(500).json({ message: "Internal Server Error" });
  }
});

module.exports = router; */

const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const { sendPasswordResetEmail } = require("../utils/email");
const PasswordResetToken = require("../models/PasswordResetToken");
const { OAuth2Client } = require("google-auth-library");
const User = require("../models/User");
const auth = require("../middleware/auth");

const router = express.Router();
const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

// Signup Route
router.post("/signup", async (req, res) => {
  const { name, email, password } = req.body;

  console.log("Signup Request Received:", { name, email, password });

  try {
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ message: "User already exists. Please log in." });
    }

    const user = new User({ name, email, password });
    await user.save();

    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, { expiresIn: "1h" });

    console.log("Signup Successful:", { userId: user._id, email });
    res.status(201).json({ message: "Signup successful!", token, user: { id: user._id, name, email } });
  } catch (error) {
    console.error("Signup Error:", error);
    res.status(500).json({ message: "Internal Server Error" });
  }
});

// Login Route
router.post("/login", async (req, res) => {
  const { email, password } = req.body;

  console.log("Login Request Received:", { email, password });

  try {
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    const isMatch = await user.comparePassword(password);
    console.log("Password Match:", isMatch);

    if (!isMatch) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, { expiresIn: "1h" });

    console.log("Login Successful:", { userId: user._id, email });
    res.status(200).json({ message: "Login successful!", token, user: { id: user._id, name: user.name, email } });
  } catch (error) {
    console.error("Login Error:", error);
    res.status(500).json({ message: "Internal Server Error" });
  }
});

// Google OAuth Route
router.post("/google", async (req, res) => {
  const { credential } = req.body;

  try {
    // Verify the Google ID token
    const ticket = await client.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();
    const { sub: googleId, email, name, picture } = payload;

    // Check if the user already exists
    let user = await User.findOne({ $or: [{ googleId }, { email }] });

    if (!user) {
      // Create a new user if they don't exist
      user = new User({ name, email, googleId });
      await user.save();
    } else if (!user.googleId) {
      // Link Google account to existing user
      user.googleId = googleId;
      await user.save();
    }

    // Generate a JWT token
    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, { expiresIn: "1h" });

    console.log("Google Login Successful:", { userId: user._id, email });
    res.status(200).json({ message: "Google login successful!", token, user: { id: user._id, name, email } });
  } catch (error) {
    console.error("Google Login Error:", error);
    res.status(500).json({ message: "Google login failed" });
  }
});

// Me Route
router.get("/me", auth, async (req, res) => {
  console.log("Fetch User Details Request Received:", { userId: req.userId });

  try {
    const user = await User.findById(req.userId).select("-password");
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    console.log("User Details Fetched Successfully:", { userId: user._id, email: user.email });
    res.status(200).json(user);
  } catch (error) {
    console.error("Fetch User Details Error:", error);
    res.status(500).json({ message: "Internal Server Error" });
  }
});

// Forgot Password Route
router.post("/forgot-password", async (req, res) => {
  const { email } = req.body;

  try {
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    // Generate a reset token
    const resetToken = crypto.randomBytes(20).toString("hex");

    // Save the reset token to the database
    const resetTokenEntry = new PasswordResetToken({
      userId: user._id,
      token: resetToken,
    });
    await resetTokenEntry.save();

    // Send the reset link via email
    const resetLink = `https://arvindthetech.github.io/quickquant/reset-password?token=${resetToken}`;
    await sendPasswordResetEmail(email, resetLink);

    res.status(200).json({ message: "Password reset email sent" });
  } catch (error) {
    console.error("Forgot Password Error:", error);
    res.status(500).json({ message: "Internal Server Error" });
  }
});

// Reset Password Route
router.post("/reset-password", async (req, res) => {
  const { token, newPassword } = req.body;

  try {
    // Find the reset token
    const resetTokenEntry = await PasswordResetToken.findOne({ token });
    if (!resetTokenEntry) {
      return res.status(400).json({ message: "Invalid or expired token" });
    }

    // Find the user
    const user = await User.findById(resetTokenEntry.userId);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    // Update the user's password
    await user.updatePassword(newPassword);

    // Delete the reset token
    await PasswordResetToken.deleteOne({ token });

    res.status(200).json({ message: "Password reset successful" });
  } catch (error) {
    console.error("Reset Password Error:", error);
    res.status(500).json({ message: "Internal Server Error" });
  }
});

module.exports = router;
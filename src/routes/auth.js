const express = require("express");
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

module.exports = router;
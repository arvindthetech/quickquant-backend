/* const express = require("express");
const User = require("../models/User");
const jwt = require("jsonwebtoken");
const auth = require("../middleware/auth"); // Import the auth middleware
const router = express.Router();

// Signup Route
router.post("/signup", async (req, res) => {
  const { name, email, password } = req.body;

  console.log("Signup Request Received:", { name, email, password }); // Log the request payload

  try {
    // Check if user already exists
    console.log("Checking if user exists...");
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      console.log("User already exists:", email); // Log the error
      return res.status(400).json({ message: "User already exists" });
    }

    // Create new user
    console.log("Creating new user...");
    const user = new User({ name, email, password });
    await user.save();

    // Generate JWT
    console.log("Generating JWT...");
    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, {
      expiresIn: "1h",
    });

    console.log("Signup Successful:", { userId: user._id, email }); // Log success
    res.status(201).json({ token });
  } catch (error) {
    console.error("Signup Error:", error); // Log the error
    res.status(500).json({ message: "Something went wrong" });
  }
});

// Login Route
router.post("/login", async (req, res) => {
  const { email, password } = req.body;

  console.log("Login Request Received:", { email, password }); // Log the request payload

  try {
    // Check if user exists
    console.log("Checking if user exists...");
    const user = await User.findOne({ email });
    if (!user) {
      console.log("User not found:", email); // Log the error
      return res.status(400).json({ message: "Invalid credentials" });
    }

    // Compare passwords
    console.log("Comparing passwords...");
    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      console.log("Password mismatch for user:", email); // Log the error
      return res.status(400).json({ message: "Invalid credentials" });
    }

    // Generate JWT
    console.log("Generating JWT...");
    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, {
      expiresIn: "1h",
    });

    console.log("Login Successful:", { userId: user._id, email }); // Log success
    res.status(200).json({ token });
  } catch (error) {
    console.error("Login Error:", error); // Log the error
    res.status(500).json({ message: "Something went wrong" });
  }
});

// Protected Route: Fetch User Details
router.get("/me", auth, async (req, res) => {
  console.log("Fetch User Details Request Received:", { userId: req.userId }); // Log the request

  try {
    // Fetch user details (excluding the password)
    console.log("Fetching user details...");
    const user = await User.findById(req.userId).select("-password");
    if (!user) {
      console.log("User not found:", req.userId); // Log the error
      return res.status(404).json({ message: "User not found" });
    }

    console.log("User Details Fetched Successfully:", { userId: user._id, email: user.email }); // Log success
    res.status(200).json(user);
  } catch (error) {
    console.error("Fetch User Details Error:", error); // Log the error
    res.status(500).json({ message: "Something went wrong" });
  }
});

module.exports = router; */

const express = require("express");
const bcrypt = require("bcryptjs"); // Import bcrypt for password hashing
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const auth = require("../middleware/auth"); // Import the auth middleware

const router = express.Router();

// Signup Route
router.post("/signup", async (req, res) => {
  const { name, email, password } = req.body;

  console.log("Signup Request Received:", { name, email }); // Log request

  try {
    // Check if user already exists
    console.log("Checking if user exists...");
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      console.log("User already exists:", email);
      return res.status(400).json({ message: "User already exists. Please log in." });
    }

    // Hash the password before saving
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Create new user
    console.log("Creating new user...");
    const user = new User({ name, email, password: hashedPassword });
    await user.save();

    // Generate JWT token
    console.log("Generating JWT...");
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

  console.log("Login Request Received:", { email });

  try {
    // Check if user exists
    console.log("Checking if user exists...");
    const user = await User.findOne({ email });
    if (!user) {
      console.log("User not found:", email);
      return res.status(400).json({ message: "Invalid credentials" });
    }

    // Compare passwords
    console.log("Comparing passwords...");
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      console.log("Password mismatch for user:", email);
      return res.status(400).json({ message: "Invalid credentials" });
    }

    // Generate JWT token
    console.log("Generating JWT...");
    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, { expiresIn: "1h" });

    console.log("Login Successful:", { userId: user._id, email });
    res.status(200).json({ message: "Login successful!", token, user: { id: user._id, name: user.name, email } });

  } catch (error) {
    console.error("Login Error:", error);
    res.status(500).json({ message: "Internal Server Error" });
  }
});

// Protected Route: Fetch User Details
router.get("/me", auth, async (req, res) => {
  console.log("Fetch User Details Request Received:", { userId: req.userId });

  try {
    console.log("Fetching user details...");
    const user = await User.findById(req.userId).select("-password"); // Exclude password
    if (!user) {
      console.log("User not found:", req.userId);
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
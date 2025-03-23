import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { OAuth2Client } from 'google-auth-library';
import { sendPasswordResetEmail } from '../utils/email.js';
import PasswordResetToken from '../models/PasswordResetToken.js';
import User from '../models/User.js';
import auth from '../middleware/auth.js';

const router = express.Router();
const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

// Signup Route
router.post('/signup', async (req, res) => {
    const { name, email, password, education, targetExam } = req.body;
    console.log('Signup Request Received:', { name, email, education, targetExam });
    try {
        // Check if the user already exists
        const existingUser = await User.findOne({ email });
        if (existingUser) {
            return res.status(400).json({ message: 'User already exists. Please log in.' });
        }

        // Hash the password before saving
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        // Create and save new user
        const user = new User({ name, email, password: hashedPassword, education, targetExam });
        await user.save();

        // Generate JWT token
        const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, { expiresIn: '1h' });

        console.log('Signup Successful:', { userId: user._id, email });
        res.status(201).json({
            message: 'Signup successful!',
            token,
            user: { id: user._id, name, email, education, targetExam },
        });
    } catch (error) {
        console.error('Signup Error:', error);
        res.status(500).json({ message: 'Internal Server Error' });
    }
});

// Login Route
router.post('/login', async (req, res) => {
    const { email, password } = req.body;
    console.log('Login Request Received:', { email });
    try {
        const user = await User.findOne({ email });
        if (!user) {
            return res.status(400).json({ message: 'Invalid credentials' });
        }

        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(400).json({ message: 'Invalid credentials' });
        }

        const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, { expiresIn: '1h' });

        console.log('Login Successful:', { userId: user._id, email });
        res.status(200).json({
            message: 'Login successful!',
            token,
            user: { id: user._id, name: user.name, email },
        });
    } catch (error) {
        console.error('Login Error:', error);
        res.status(500).json({ message: 'Internal Server Error' });
    }
});

// Google OAuth Route
router.post('/google', async (req, res) => {
    const { credential } = req.body;
    try {
        // Verify Google ID token
        const ticket = await client.verifyIdToken({
            idToken: credential,
            audience: process.env.GOOGLE_CLIENT_ID,
        });

        const payload = ticket.getPayload();
        const { sub: googleId, email, name, picture } = payload;

        // Check if the user exists
        let user = await User.findOne({ $or: [{ googleId }, { email }] });

        if (!user) {
            // Create a new user if they don't exist
            user = new User({
                name,
                email,
                googleId,
                avatar: picture,
                targetExam: 'Not specified',
                education: 'Not specified',
            });
            await user.save();
        } else {
            // Link Google account and update avatar if missing
            if (!user.googleId) user.googleId = googleId;
            if (!user.avatar) user.avatar = picture;
            await user.save();
        }

        // Generate JWT token
        const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, { expiresIn: '7d' });

        console.log('Google Login Successful:', { userId: user._id, email });
        res.status(200).json({
            message: 'Google login successful!',
            token,
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                avatar: user.avatar,
                targetExam: user.targetExam,
                education: user.education,
            },
        });
    } catch (error) {
        console.error('Google Login Error:', error);
        res.status(500).json({ message: 'Google login failed' });
    }
});

// Me Route
router.get('/me', auth, async (req, res) => {
    try {
        const user = await User.findById(req.userId).select('-password');
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        res.status(200).json(user);
    } catch (error) {
        console.error('Fetch User Details Error:', error);
        res.status(500).json({ message: 'Internal Server Error' });
    }
});

// Forgot Password Route
router.post('/forgot-password', async (req, res) => {
    const { email } = req.body;
    try {
        console.log('Forgot Password Request Received:', { email });

        // Check if the user exists
        const user = await User.findOne({ email: email.trim() });
        if (!user) {
            console.log('User not found:', email);
            return res.status(404).json({ message: 'User not found' });
        }

        // Delete old reset tokens
        await PasswordResetToken.deleteMany({ userId: user._id });

        // Generate a reset token and hash it
        const resetToken = crypto.randomBytes(20).toString('hex');
        const salt = await bcrypt.genSalt(10);
        const hashedResetToken = await bcrypt.hash(resetToken, salt);
        console.log('Reset Token Generated:', resetToken);

        // Save hashed reset token
        const resetTokenEntry = new PasswordResetToken({
            userId: user._id,
            token: hashedResetToken,
        });
        await resetTokenEntry.save();
        console.log('Reset Token Saved:', resetTokenEntry);

        // Send reset password email
        const resetLink = `${req.protocol}://${req.get('host')}/reset-password?token=${resetToken}`; // Use dynamic host
        console.log('Reset Link:', resetLink);

        await sendPasswordResetEmail(email, resetLink);
        console.log('Password Reset Email Sent');

        res.status(200).json({ message: 'Password reset email sent' });
    } catch (error) {
        console.error('Forgot Password Error:', error);
        res.status(500).json({ message: 'Something went wrong. Please try again later.' });
    }
});

// Reset Password Route
router.post('/reset-password', async (req, res) => {
    const { token, newPassword } = req.body;
    try {
        const resetTokenEntry = await PasswordResetToken.findOne({ token });

        if (!resetTokenEntry) {
            return res.status(400).json({ message: 'Invalid or expired token' });
        }

        // Token expiration check (1 hour)
        if (Date.now() - resetTokenEntry.createdAt.getTime() > 3600000) {
            await PasswordResetToken.deleteOne({ token });
            return res.status(400).json({ message: 'Token has expired' });
        }

        const user = await User.findById(resetTokenEntry.userId);
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        // Hash the new password before saving
        const hashedPassword = await bcrypt.hash(newPassword, 10);
        user.password = hashedPassword;
        await user.save();

        // Delete the reset token
        await PasswordResetToken.deleteOne({ token });

        res.status(200).json({ message: 'Password reset successful' });
    } catch (error) {
        console.error('Reset Password Error:', error);
        res.status(500).json({ message: 'Internal Server Error' });
    }
});

export default router;
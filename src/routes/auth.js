import express from 'express';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { OAuth2Client } from 'google-auth-library';
import { sendPasswordResetEmail } from '../utils/email.js';
import PasswordResetToken, { hashResetToken } from '../models/PasswordResetToken.js';
import User, { serializeUser } from '../models/User.js';
import auth from '../middleware/auth.js';

const router = express.Router();
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const PRESET_AVATARS = new Set([
  'male1',
  'male2',
  'male3',
  'female1',
  'female2',
  'female3',
]);

const isValidAvatar = (value) => {
  if (!value) return true;
  if (PRESET_AVATARS.has(value)) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

const signToken = (userId, rememberMe = true) =>
  jwt.sign({ userId }, process.env.JWT_SECRET, {
    expiresIn: rememberMe ? '30d' : '1d',
  });

const getFrontendBaseUrl = () =>
  (process.env.FRONTEND_URL || 'https://arvindthetech.github.io/quickquant').replace(
    /\/+$/,
    ''
  );

// Signup Route
router.post('/signup', async (req, res) => {
  const { name, email, password, education, targetExam, rememberMe = true } = req.body;
  try {
    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Name, email, and password are required.' });
    }
    if (String(password).length < 8) {
      return res.status(400).json({ message: 'Password must be at least 8 characters long.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(400).json({ message: 'User already exists. Please log in.' });
    }

    // Password is hashed automatically by User pre('save') hook.
    const user = new User({
      name: String(name).trim(),
      email: normalizedEmail,
      password: String(password),
      education: education ? String(education).trim() : '',
      targetExam: targetExam ? String(targetExam).trim() : '',
    });
    await user.save();

    const token = signToken(user._id, Boolean(rememberMe));
    return res.status(201).json({
      message: 'Signup successful!',
      token,
      user: serializeUser(user),
    });
  } catch (error) {
    console.error('Signup Error:', error);
    return res.status(500).json({ message: 'Internal Server Error' });
  }
});

// Login Route
router.post('/login', async (req, res) => {
  const { email, password, rememberMe = true } = req.body;
  try {
    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(400).json({ message: 'Invalid credentials' });
    }
    if (!user.password) {
      return res.status(400).json({
        message: 'This account uses Google Sign-In. Please continue with Google.',
      });
    }

    const isMatch = await user.comparePassword(String(password));
    if (!isMatch) {
      return res.status(400).json({ message: 'Invalid credentials' });
    }

    const token = signToken(user._id, Boolean(rememberMe));
    return res.status(200).json({
      message: 'Login successful!',
      token,
      user: serializeUser(user),
    });
  } catch (error) {
    console.error('Login Error:', error);
    return res.status(500).json({ message: 'Internal Server Error' });
  }
});

// Google OAuth Route
router.post('/google', async (req, res) => {
  const { credential } = req.body;
  try {
    if (!credential) {
      return res.status(400).json({ message: 'Google credential is required.' });
    }

    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });

    const payload = ticket.getPayload();
    const { sub: googleId, email, name, picture } = payload;
    const normalizedEmail = String(email).trim().toLowerCase();

    let user = await User.findOne({ $or: [{ googleId }, { email: normalizedEmail }] });

    if (!user) {
      user = new User({
        name,
        email: normalizedEmail,
        googleId,
        avatar: picture || '',
        targetExam: '',
        education: '',
        isVerified: true,
      });
      await user.save();
    } else {
      let changed = false;
      if (!user.googleId) {
        user.googleId = googleId;
        changed = true;
      }
      if (!user.avatar && picture) {
        user.avatar = picture;
        changed = true;
      }
      if (changed) {
        await user.save();
      }
    }

    const token = signToken(user._id, true);
    return res.status(200).json({
      message: 'Google login successful!',
      token,
      user: serializeUser(user),
    });
  } catch (error) {
    console.error('Google Login Error:', error);
    return res.status(500).json({ message: 'Google login failed' });
  }
});

// Get Current User
router.get('/me', auth, async (req, res) => {
  try {
    const user = await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    return res.status(200).json(serializeUser(user));
  } catch (error) {
    console.error('Fetch User Details Error:', error);
    return res.status(500).json({ message: 'Internal Server Error' });
  }
});

// Update Current User Profile
router.put('/me', auth, async (req, res) => {
  try {
    const user = await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const { name, education, targetExam, avatar } = req.body;

    if (name !== undefined) {
      const trimmedName = String(name).trim();
      if (!trimmedName) {
        return res.status(400).json({ message: 'Name cannot be empty.' });
      }
      user.name = trimmedName.slice(0, 120);
    }
    if (education !== undefined) {
      user.education = String(education).trim().slice(0, 120);
    }
    if (targetExam !== undefined) {
      user.targetExam = String(targetExam).trim().slice(0, 120);
    }
    if (avatar !== undefined) {
      const trimmedAvatar = String(avatar).trim();
      if (!isValidAvatar(trimmedAvatar)) {
        return res.status(400).json({ message: 'Invalid avatar value.' });
      }
      user.avatar = trimmedAvatar;
    }

    await user.save();
    return res.status(200).json({
      message: 'Profile updated successfully!',
      user: serializeUser(user),
    });
  } catch (error) {
    console.error('Update Profile Error:', error);
    return res.status(500).json({ message: 'Internal Server Error' });
  }
});

// Forgot Password Route
router.post('/forgot-password', async (req, res) => {
  const { email } = req.body;
  let createdTokenHash = null;
  try {
    if (!email) {
      return res.status(400).json({ message: 'Email is required.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });

    // Return a generic 200 response to avoid disclosing whether an email is registered.
    if (!user) {
      return res.status(200).json({
        message: 'If an account exists for that email, a password reset link has been sent.',
      });
    }

    await PasswordResetToken.deleteMany({ userId: user._id });

    const resetToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashResetToken(resetToken);

    await PasswordResetToken.create({
      userId: user._id,
      tokenHash,
      expiresAt: new Date(Date.now() + 3600000),
    });
    createdTokenHash = tokenHash;

    const resetLink = `${getFrontendBaseUrl()}/reset-password?token=${resetToken}`;
    await sendPasswordResetEmail(user.email, resetLink);

    return res.status(200).json({
      message: 'If an account exists for that email, a password reset link has been sent.',
    });
  } catch (error) {
    if (createdTokenHash) {
      await PasswordResetToken.deleteOne({ tokenHash: createdTokenHash }).catch(() => {});
    }
    console.error('Forgot Password Error:', {
      code: error.code,
      message: error.message,
    });
    if (error.code === 'EMAIL_NOT_CONFIGURED') {
      return res.status(503).json({
        message: 'Password reset email service is not configured yet. Please contact support.',
      });
    }
    if (error.code === 'ETIMEDOUT' || error.code === 'ECONNREFUSED' || error.code === 'ENETUNREACH') {
      return res.status(502).json({
        message: 'Unable to send reset email right now (email server unreachable). Please try again later.',
      });
    }
    return res.status(500).json({ message: 'Something went wrong. Please try again later.' });
  }
});

// Reset Password Route
router.post('/reset-password', async (req, res) => {
  const { token, newPassword } = req.body;
  try {
    if (!token || !newPassword) {
      return res.status(400).json({ message: 'Token and new password are required.' });
    }
    if (String(newPassword).length < 8) {
      return res.status(400).json({ message: 'Password must be at least 8 characters long.' });
    }

    const tokenHash = hashResetToken(String(token));
    const resetTokenEntry = await PasswordResetToken.findOne({ tokenHash });

    if (!resetTokenEntry) {
      return res.status(400).json({ message: 'Invalid or expired token.' });
    }

    if (resetTokenEntry.expiresAt.getTime() < Date.now()) {
      await PasswordResetToken.deleteOne({ _id: resetTokenEntry._id });
      return res.status(400).json({ message: 'Token has expired.' });
    }

    const user = await User.findById(resetTokenEntry.userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    // Password is hashed automatically by User pre('save') hook.
    user.password = String(newPassword);
    await user.save();

    await PasswordResetToken.deleteMany({ userId: user._id });

    return res.status(200).json({ message: 'Password reset successful!' });
  } catch (error) {
    console.error('Reset Password Error:', error);
    return res.status(500).json({ message: 'Internal Server Error' });
  }
});

export default router;
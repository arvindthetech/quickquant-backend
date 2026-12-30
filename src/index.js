import dotenv from 'dotenv';
import express from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import authRoutes from './routes/auth.js';
import contactRoutes from './routes/contact.js';
import progressRoutes from './routes/progress.js';
import leaderboardRoutes from './routes/leaderboard.js';
import PasswordResetToken from './models/PasswordResetToken.js';
import { getEmailTransportName } from './utils/email.js';

dotenv.config();

if (!process.env.MONGO_URI) {
  console.error('ERROR: MONGO_URI is not defined in .env');
  process.exit(1);
}
if (!process.env.JWT_SECRET) {
  console.error('ERROR: JWT_SECRET is not defined in .env');
  process.exit(1);
}

const app = express();

const allowedOrigins = [
  'http://localhost:3000',
  'http://localhost:5173',
  'https://arvindthetech.github.io',
  ...(process.env.FRONTEND_ORIGIN ? [process.env.FRONTEND_ORIGIN] : []),
];

app.use(
  cors({
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

app.use(express.json({ limit: '1mb' }));

const cleanupLegacyIndexes = async () => {
  try {
    const indexes = await PasswordResetToken.collection.indexes();
    const hasLegacyTokenIndex = indexes.some((idx) => idx.name === 'token_1');
    if (hasLegacyTokenIndex) {
      await PasswordResetToken.collection.dropIndex('token_1');
      console.log('Dropped legacy passwordresettokens.token_1 index');
    }
  } catch (err) {
    // Ignore NamespaceNotFound / IndexNotFound on fresh databases
    if (err.code !== 26 && err.code !== 27) {
      console.error('Legacy index cleanup warning:', err.message);
    }
  }
};

mongoose
  .connect(process.env.MONGO_URI)
  .then(async () => {
    console.log('MongoDB connected');
    await cleanupLegacyIndexes();
  })
  .catch((err) => console.error('MongoDB connection error:', err));

app.get('/', (req, res) => {
  res.send('QuickQuant Backend is running!');
});

app.use('/api/auth', authRoutes);
app.use('/api/progress', progressRoutes);
app.use('/api/leaderboard', leaderboardRoutes);
app.use('/api', contactRoutes);

app.use((err, req, res, next) => {
  console.error('Internal Server Error:', err);
  res.status(500).json({ error: 'Internal Server Error' });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT} (email transport: ${getEmailTransportName()})`);
});
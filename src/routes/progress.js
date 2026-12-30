import express from 'express';
import QuizAttempt from '../models/QuizAttempt.js';
import auth from '../middleware/auth.js';

const router = express.Router();

const clampInt = (value, min, max, fallback = min) => {
  const parsed = Number.parseInt(value, 10);
  if (Number.isNaN(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
};

const normalizeAttempt = (raw, userId) => {
  const topicId = String(raw?.topicId || '').trim().slice(0, 60);
  if (!topicId) return null;

  const correct = clampInt(raw.correct, 0, 500, 0);
  const incorrect = clampInt(raw.incorrect, 0, 500, 0);
  if (correct + incorrect === 0) return null;

  const attemptedAt = raw.createdAt ? new Date(raw.createdAt) : new Date();
  const safeDate = Number.isNaN(attemptedAt.getTime()) ? new Date() : attemptedAt;

  return {
    userId,
    clientId: raw.id || raw.clientId ? String(raw.id || raw.clientId).trim().slice(0, 80) : undefined,
    topicId,
    topicTitle: String(raw.topicTitle || topicId).trim().slice(0, 120),
    difficulty: String(raw.difficulty || 'default').trim().slice(0, 40),
    correct,
    incorrect,
    totalQuestions: clampInt(raw.totalQuestions, 1, 500, correct + incorrect),
    elapsedSeconds: clampInt(raw.elapsedSeconds, 0, 86400, 0),
    attemptedAt: safeDate,
  };
};

export const buildProgressSummary = (attempts) => {
  let totalCorrect = 0;
  let totalIncorrect = 0;
  const byTopic = new Map();

  for (const item of attempts) {
    totalCorrect += item.correct;
    totalIncorrect += item.incorrect;

    const prev = byTopic.get(item.topicId) || {
      topicId: item.topicId,
      topicTitle: item.topicTitle || item.topicId,
      attempts: 0,
      correct: 0,
      incorrect: 0,
      elapsedTotal: 0,
      bestTimeSeconds: null,
      lastAttemptAt: item.attemptedAt,
    };

    prev.attempts += 1;
    prev.correct += item.correct;
    prev.incorrect += item.incorrect;
    prev.elapsedTotal += item.elapsedSeconds;
    if (
      item.correct > 0 &&
      (prev.bestTimeSeconds === null || item.elapsedSeconds < prev.bestTimeSeconds)
    ) {
      prev.bestTimeSeconds = item.elapsedSeconds;
    }
    if (item.attemptedAt > prev.lastAttemptAt) {
      prev.lastAttemptAt = item.attemptedAt;
    }

    byTopic.set(item.topicId, prev);
  }

  const totalAnswered = totalCorrect + totalIncorrect;

  return {
    totalAttempts: attempts.length,
    totalCorrect,
    totalIncorrect,
    accuracy: totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0,
    topics: Array.from(byTopic.values()).map((topic) => {
      const answered = topic.correct + topic.incorrect;
      return {
        topicId: topic.topicId,
        topicTitle: topic.topicTitle,
        attempts: topic.attempts,
        correct: topic.correct,
        incorrect: topic.incorrect,
        accuracy: answered > 0 ? Math.round((topic.correct / answered) * 100) : 0,
        avgTimeSeconds: Math.round(topic.elapsedTotal / topic.attempts),
        bestTimeSeconds: topic.bestTimeSeconds,
        lastAttemptAt: topic.lastAttemptAt,
      };
    }),
    recentAttempts: attempts.slice(0, 100).map((item) => ({
      id: item.clientId || String(item._id),
      topicId: item.topicId,
      topicTitle: item.topicTitle,
      difficulty: item.difficulty,
      correct: item.correct,
      incorrect: item.incorrect,
      totalQuestions: item.totalQuestions,
      elapsedSeconds: item.elapsedSeconds,
      createdAt: item.attemptedAt,
    })),
  };
};

// GET /api/progress - Fetch aggregated progress stats + recent attempts
router.get('/', auth, async (req, res) => {
  try {
    const attempts = await QuizAttempt.find({ userId: req.userId })
      .sort({ attemptedAt: -1 })
      .limit(500)
      .lean();
    return res.status(200).json(buildProgressSummary(attempts));
  } catch (error) {
    console.error('Fetch Progress Error:', error);
    return res.status(500).json({ message: 'Failed to load progress.' });
  }
});

// POST /api/progress - Save a single attempt (idempotent when clientId provided)
router.post('/', auth, async (req, res) => {
  try {
    const normalized = normalizeAttempt(req.body, req.userId);
    if (!normalized) {
      return res.status(400).json({ message: 'Invalid quiz attempt data.' });
    }

    let saved;
    if (normalized.clientId) {
      saved = await QuizAttempt.findOneAndUpdate(
        { userId: req.userId, clientId: normalized.clientId },
        { $setOnInsert: normalized },
        { upsert: true, new: true }
      );
    } else {
      saved = await QuizAttempt.create(normalized);
    }

    return res.status(201).json({
      message: 'Attempt saved.',
      attempt: {
        id: saved.clientId || String(saved._id),
        topicId: saved.topicId,
        topicTitle: saved.topicTitle,
        difficulty: saved.difficulty,
        correct: saved.correct,
        incorrect: saved.incorrect,
        totalQuestions: saved.totalQuestions,
        elapsedSeconds: saved.elapsedSeconds,
        createdAt: saved.attemptedAt,
      },
    });
  } catch (error) {
    console.error('Save Progress Error:', error);
    return res.status(500).json({ message: 'Failed to save progress.' });
  }
});

// POST /api/progress/sync - Idempotently sync up to 100 local guest attempts
router.post('/sync', auth, async (req, res) => {
  try {
    const rawList = Array.isArray(req.body?.attempts) ? req.body.attempts.slice(0, 100) : [];
    const normalizedList = rawList
      .map((item) => normalizeAttempt(item, req.userId))
      .filter(Boolean);

    if (normalizedList.length > 0) {
      const ops = normalizedList.map((doc) => {
        if (doc.clientId) {
          return {
            updateOne: {
              filter: { userId: req.userId, clientId: doc.clientId },
              update: { $setOnInsert: doc },
              upsert: true,
            },
          };
        }
        return { insertOne: { document: doc } };
      });
      await QuizAttempt.bulkWrite(ops, { ordered: false });
    }

    const attempts = await QuizAttempt.find({ userId: req.userId })
      .sort({ attemptedAt: -1 })
      .limit(500)
      .lean();
    return res.status(200).json(buildProgressSummary(attempts));
  } catch (error) {
    console.error('Sync Progress Error:', error);
    return res.status(500).json({ message: 'Failed to sync progress.' });
  }
});

// DELETE /api/progress - Clear all attempts for the authenticated user
router.delete('/', auth, async (req, res) => {
  try {
    await QuizAttempt.deleteMany({ userId: req.userId });
    return res.status(200).json({ message: 'Progress cleared.' });
  } catch (error) {
    console.error('Clear Progress Error:', error);
    return res.status(500).json({ message: 'Failed to clear progress.' });
  }
});

export default router;

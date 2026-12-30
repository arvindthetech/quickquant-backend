import express from 'express';
import QuizAttempt from '../models/QuizAttempt.js';
import User from '../models/User.js';
import auth from '../middleware/auth.js';

const router = express.Router();

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const CACHE_TTL_MS = 60 * 1000;
const MAX_LEADERBOARD_ENTRIES = 25;

const DIFFICULTY_WEIGHTS = {
  level1: 1.0,
  easy: 1.0,
  basic: 1.0,
  range: 1.0,
  default: 1.0,
  level2: 1.2,
  medium: 1.2,
  f2p: 1.15,
  p2f: 1.15,
  mixed: 1.25,
  level3: 1.4,
  hard: 1.4,
  advanced: 1.4,
  sprint: 1.35,
  daily: 1.4,
  level4: 1.5,
};

// Lightweight in-memory cache so Render Free doesn't hammer MongoDB Atlas on refreshes.
const cache = {
  weekly: { key: null, expiresAt: 0, ranked: [] },
  daily: { key: null, expiresAt: 0, ranked: [] },
};

export const getIstDateParts = (now = new Date()) => {
  const istDate = new Date(now.getTime() + IST_OFFSET_MS);
  return {
    year: istDate.getUTCFullYear(),
    month: istDate.getUTCMonth(),
    day: istDate.getUTCDate(),
    dayOfWeek: istDate.getUTCDay(), // 0 = Sun, 1 = Mon
  };
};

export const getIstDayKey = (now = new Date()) => {
  const { year, month, day } = getIstDateParts(now);
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

export const getIstDayStartUtc = (now = new Date()) => {
  const { year, month, day } = getIstDateParts(now);
  return new Date(Date.UTC(year, month, day) - IST_OFFSET_MS);
};

export const getIstWeekStartUtc = (now = new Date()) => {
  const { year, month, day, dayOfWeek } = getIstDateParts(now);
  const daysSinceMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
  return new Date(Date.UTC(year, month, day - daysSinceMonday) - IST_OFFSET_MS);
};

// Mirrors frontend src/utils/gamification.js computeAttemptXp.
export const computeAttemptXp = (attempt) => {
  const correct = Math.max(0, Number(attempt?.correct) || 0);
  const incorrect = Math.max(0, Number(attempt?.incorrect) || 0);
  const answered = correct + incorrect;
  if (correct === 0 || answered === 0) return 0;

  const weight = DIFFICULTY_WEIGHTS[attempt?.difficulty] || 1.0;
  let xp = Math.round(correct * 10 * weight);

  const accuracy = (correct / answered) * 100;
  if (accuracy === 100 && correct >= 5) {
    xp += 20;
  } else if (accuracy >= 80 && answered >= 5) {
    xp += 10;
  }

  const elapsed = Number(attempt?.elapsedSeconds) || 0;
  if (elapsed > 0 && correct >= 5) {
    const avgSec = elapsed / answered;
    if (avgSec <= 2.5) {
      xp += 15;
    } else if (avgSec <= 4) {
      xp += 8;
    }
  }

  return xp;
};

const toFirstName = (name) => {
  const trimmed = String(name || '').trim();
  if (!trimmed) return 'Learner';
  return trimmed.split(/\s+/)[0].slice(0, 24);
};

const attachUserProfiles = async (rows) => {
  if (rows.length === 0) return [];
  const userIds = rows.map((r) => r.userId);
  const users = await User.find({ _id: { $in: userIds } })
    .select('name avatar targetExam')
    .lean();
  const byId = new Map(users.map((u) => [String(u._id), u]));

  return rows.map((row, idx) => {
    const profile = byId.get(String(row.userId));
    return {
      rank: idx + 1,
      userId: String(row.userId),
      displayName: toFirstName(profile?.name),
      avatar: profile?.avatar || '',
      targetExam: String(profile?.targetExam || '').slice(0, 40),
      ...row.metrics,
    };
  });
};

const formatResponse = (ranked, currentUserId, extra = {}) => {
  const meId = String(currentUserId);
  const myEntryRaw = ranked.find((entry) => entry.userId === meId) || null;

  const sanitize = (entry) => ({
    rank: entry.rank,
    displayName: entry.displayName,
    avatar: entry.avatar,
    targetExam: entry.targetExam,
    isMe: entry.userId === meId,
    ...(entry.weeklyXp !== undefined ? { weeklyXp: entry.weeklyXp } : {}),
    ...(entry.runs !== undefined ? { runs: entry.runs } : {}),
    ...(entry.correct !== undefined ? { correct: entry.correct } : {}),
    ...(entry.total !== undefined ? { total: entry.total } : {}),
    ...(entry.accuracy !== undefined ? { accuracy: entry.accuracy } : {}),
    ...(entry.elapsedSeconds !== undefined
      ? { elapsedSeconds: entry.elapsedSeconds }
      : {}),
  });

  return {
    ...extra,
    totalParticipants: ranked.length,
    entries: ranked.slice(0, MAX_LEADERBOARD_ENTRIES).map(sanitize),
    myRank: myEntryRaw ? sanitize(myEntryRaw) : null,
  };
};

// GET /api/leaderboard/weekly - Signed-in only weekly XP ranking (Monday 00:00 IST reset)
router.get('/weekly', auth, async (req, res) => {
  try {
    const now = new Date();
    const weekStart = getIstWeekStartUtc(now);
    const cacheKey = weekStart.toISOString();

    let ranked;
    if (cache.weekly.key === cacheKey && cache.weekly.expiresAt > Date.now()) {
      ranked = cache.weekly.ranked;
    } else {
      const attempts = await QuizAttempt.find({ attemptedAt: { $gte: weekStart } })
        .select('userId difficulty correct incorrect elapsedSeconds')
        .sort({ attemptedAt: -1 })
        .limit(5000)
        .lean();

      const byUser = new Map();
      for (const att of attempts) {
        const key = String(att.userId);
        const prev = byUser.get(key) || {
          userId: att.userId,
          weeklyXp: 0,
          runs: 0,
          correct: 0,
          incorrect: 0,
        };
        prev.weeklyXp += computeAttemptXp(att);
        prev.runs += 1;
        prev.correct += Math.max(0, att.correct || 0);
        prev.incorrect += Math.max(0, att.incorrect || 0);
        byUser.set(key, prev);
      }

      const sorted = Array.from(byUser.values())
        .map((item) => {
          const total = item.correct + item.incorrect;
          const accuracy = total > 0 ? Math.round((item.correct / total) * 100) : 0;
          return {
            userId: item.userId,
            metrics: {
              weeklyXp: item.weeklyXp,
              runs: item.runs,
              correct: item.correct,
              total,
              accuracy,
            },
          };
        })
        .sort((a, b) => {
          if (b.metrics.weeklyXp !== a.metrics.weeklyXp) {
            return b.metrics.weeklyXp - a.metrics.weeklyXp;
          }
          if (b.metrics.accuracy !== a.metrics.accuracy) {
            return b.metrics.accuracy - a.metrics.accuracy;
          }
          return b.metrics.correct - a.metrics.correct;
        });

      ranked = await attachUserProfiles(sorted);
      cache.weekly = {
        key: cacheKey,
        expiresAt: Date.now() + CACHE_TTL_MS,
        ranked,
      };
    }

    const weekEnd = new Date(weekStart.getTime() + 7 * DAY_MS);
    return res.status(200).json(
      formatResponse(ranked, req.userId, {
        periodStart: weekStart.toISOString(),
        periodEnd: weekEnd.toISOString(),
        resetLabel: 'Resets Monday 00:00 IST',
      })
    );
  } catch (error) {
    console.error('Weekly Leaderboard Error:', error);
    return res.status(500).json({ message: 'Failed to load weekly leaderboard.' });
  }
});

// GET /api/leaderboard/daily - Signed-in only Daily Sprint ranking (first attempt per user today IST)
router.get('/daily', auth, async (req, res) => {
  try {
    const now = new Date();
    const dayStart = getIstDayStartUtc(now);
    const dateKey = getIstDayKey(now);

    let ranked;
    if (cache.daily.key === dateKey && cache.daily.expiresAt > Date.now()) {
      ranked = cache.daily.ranked;
    } else {
      const attempts = await QuizAttempt.find({
        topicId: 'daily-sprint',
        attemptedAt: { $gte: dayStart },
      })
        .select('userId correct incorrect totalQuestions elapsedSeconds attemptedAt')
        .sort({ attemptedAt: 1 }) // Ascending so first attempt wins
        .limit(2000)
        .lean();

      const firstByUser = new Map();
      for (const att of attempts) {
        const key = String(att.userId);
        if (firstByUser.has(key)) continue;
        const correct = Math.max(0, att.correct || 0);
        const incorrect = Math.max(0, att.incorrect || 0);
        const total = correct + incorrect;
        const accuracy = total > 0 ? Math.round((correct / total) * 100) : 0;
        firstByUser.set(key, {
          userId: att.userId,
          metrics: {
            correct,
            total,
            accuracy,
            elapsedSeconds: Math.max(0, att.elapsedSeconds || 0),
          },
        });
      }

      const sorted = Array.from(firstByUser.values()).sort((a, b) => {
        if (b.metrics.correct !== a.metrics.correct) {
          return b.metrics.correct - a.metrics.correct;
        }
        if (b.metrics.accuracy !== a.metrics.accuracy) {
          return b.metrics.accuracy - a.metrics.accuracy;
        }
        return a.metrics.elapsedSeconds - b.metrics.elapsedSeconds;
      });

      ranked = await attachUserProfiles(sorted);
      cache.daily = {
        key: dateKey,
        expiresAt: Date.now() + CACHE_TTL_MS,
        ranked,
      };
    }

    return res.status(200).json(
      formatResponse(ranked, req.userId, {
        dateKey,
        resetLabel: 'Resets daily 00:00 IST · First attempt counts',
      })
    );
  } catch (error) {
    console.error('Daily Leaderboard Error:', error);
    return res.status(500).json({ message: 'Failed to load daily leaderboard.' });
  }
});

export default router;

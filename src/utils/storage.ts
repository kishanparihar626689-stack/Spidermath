import { SAMPLE_LESSON } from '../data/curriculum';
import type { TeachingLesson, UserPreferences, UserStats } from '../types';

const LESSONS_KEY = 'guru_ai_lessons_v1';
const STATS_KEY = 'guru_ai_stats_v1';
const PREFS_KEY = 'guru_ai_prefs_v1';

const getTodayISO = () => new Date().toISOString().slice(0, 10);

const DEFAULT_PREFS: UserPreferences = {
  name: 'विद्यार्थी',
  level: 'intermediate',
  examMode: 'standard',
  voiceGender: 'female',
  voiceSpeed: 1,
  theme: 'light',
};

const DEFAULT_STATS: UserStats = {
  totalSolved: 1,
  practiceAttempted: 4,
  practiceCorrect: 3,
  dailyGoal: 5,
  todaySolved: 1,
  streakDays: 1,
  lastActiveDate: getTodayISO(),
  subjectStats: {
    Geometry: { attempted: 2, correct: 2, lessonsViewed: 1 },
    Percentage: { attempted: 2, correct: 1, lessonsViewed: 0 },
  },
  weeklyActivity: [
    { day: 'सोम', count: 2, accuracy: 75 },
    { day: 'मंगल', count: 3, accuracy: 80 },
    { day: 'बुध', count: 1, accuracy: 100 },
    { day: 'गुरु', count: 4, accuracy: 75 },
    { day: 'शुक्र', count: 2, accuracy: 50 },
    { day: 'शनि', count: 3, accuracy: 85 },
    { day: 'रवि', count: 1, accuracy: 75 },
  ],
};

export function loadLessons(): TeachingLesson[] {
  try {
    const raw = localStorage.getItem(LESSONS_KEY);
    if (!raw) return [SAMPLE_LESSON];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : [SAMPLE_LESSON];
  } catch {
    return [SAMPLE_LESSON];
  }
}

export function saveLessons(lessons: TeachingLesson[]): void {
  try {
    const sanitized = lessons.slice(0, 50).map(({ liveImages: _omit, ...rest }) => rest);
    localStorage.setItem(LESSONS_KEY, JSON.stringify(sanitized));
  } catch {
    // ignore storage quota
  }
}

export function loadPreferences(): UserPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePreferences(prefs: UserPreferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export function loadStats(): UserStats {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (!raw) return DEFAULT_STATS;
    const parsed = { ...DEFAULT_STATS, ...JSON.parse(raw) } as UserStats;
    const today = getTodayISO();
    if (parsed.lastActiveDate !== today) {
      const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      parsed.streakDays = parsed.lastActiveDate === yesterday ? parsed.streakDays + 1 : 1;
      parsed.todaySolved = 0;
      parsed.lastActiveDate = today;
    }
    return parsed;
  } catch {
    return DEFAULT_STATS;
  }
}

export function saveStats(stats: UserStats): void {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    // ignore
  }
}

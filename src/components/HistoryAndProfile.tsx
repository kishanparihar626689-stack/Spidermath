import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Download,
  Flame,
  Moon,
  Search,
  ShieldCheck,
  StickyNote,
  Sun,
  Target,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import type { ExamMode, StudentLevel, TeachingLesson, UserPreferences, UserStats } from '../types';
import { MathText } from './MathText';

interface HistoryViewProps {
  lessons: TeachingLesson[];
  onOpenLesson: (lesson: TeachingLesson) => void;
  onToggleBookmark: (lessonId: string) => void;
  onSaveNote: (lessonId: string, note: string) => void;
  onDeleteLesson: (lessonId: string) => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  lessons,
  onOpenLesson,
  onToggleBookmark,
  onSaveNote,
  onDeleteLesson,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'bookmarked' | 'notes'>('all');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return lessons.filter((l) => {
      if (filter === 'bookmarked' && !l.bookmarked) return false;
      if (filter === 'notes' && !l.offlineNote?.trim()) return false;
      if (!q) return true;
      return (
        l.detectedQuestion.toLowerCase().includes(q) ||
        l.subject.toLowerCase().includes(q) ||
        l.topic.toLowerCase().includes(q) ||
        (l.offlineNote || '').toLowerCase().includes(q)
      );
    });
  }, [lessons, search, filter]);

  const handleExportNotes = () => {
    const content = lessons
      .map(
        (l, idx) =>
          `${idx + 1}. [${l.subject} - ${l.topic}]\nसवाल: ${l.originalQuestion}\nसूत्र: ${l.formulaUsed.name}\nउत्तर: ${l.finalAnswerText}\n${
            l.offlineNote ? `मेरा नोट: ${l.offlineNote}\n` : ''
          }----------------------------------------`
      )
      .join('\n\n');

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'GURU-AI-Offline-Notes.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              सवालों का इतिहास, बुकमार्क व ऑफ़लाइन नोट्स
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              हल किए गए सभी सवाल और आपके व्यक्तिगत नोट्स यहाँ सुरक्षित रहते हैं
            </p>
          </div>
          <button
            onClick={handleExportNotes}
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            <span>ऑफ़लाइन नोट्स डाउनलोड करें</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="सवाल, विषय या नोट्स खोजें..."
              className="w-full min-h-[42px] pl-10 pr-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 shrink-0">
            {(
              [
                { id: 'all', label: 'सभी' },
                { id: 'bookmarked', label: 'बुकमार्क' },
                { id: 'notes', label: 'नोट्स' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                onClick={() => setFilter(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  filter === t.id
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          इस श्रेणी में कोई सवाल नहीं मिला।
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    {item.subject} · {item.topic}
                  </span>
                  <span className="font-mono-tabular">
                    {new Date(item.createdAt).toLocaleDateString('hi-IN')}
                  </span>
                </div>
                <button
                  onClick={() => onOpenLesson(item)}
                  className="text-left text-sm sm:text-base font-medium text-slate-900 dark:text-slate-100 hover:text-amber-700 dark:hover:text-amber-400 transition-colors line-clamp-3"
                >
                  <MathText text={item.detectedQuestion} />
                </button>
                {editingNoteId === item.id ? (
                  <div className="space-y-2 pt-1">
                    <textarea
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      rows={2}
                      placeholder="इस सवाल से जुड़ा अपना शॉर्टकट या नोट लिखें..."
                      className="w-full rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50/50 dark:bg-slate-950 p-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          onSaveNote(item.id, noteDraft.trim());
                          setEditingNoteId(null);
                        }}
                        className="px-3 py-1 rounded-lg bg-emerald-700 text-white text-xs font-medium"
                      >
                        सेव करें
                      </button>
                      <button
                        onClick={() => setEditingNoteId(null)}
                        className="px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300"
                      >
                        रद्द करें
                      </button>
                    </div>
                  </div>
                ) : item.offlineNote ? (
                  <div className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-slate-950 border border-amber-200/70 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 flex items-start gap-1.5">
                    <StickyNote className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                    <span>{item.offlineNote}</span>
                  </div>
                ) : null}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  onClick={() => onOpenLesson(item)}
                  className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                >
                  ब्लैकबोर्ड पर खोलें →
                </button>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => {
                      setEditingNoteId(item.id);
                      setNoteDraft(item.offlineNote || '');
                    }}
                    className="p-2 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                    aria-label="नोट लिखें"
                  >
                    <StickyNote className={`w-4 h-4 ${item.offlineNote ? 'text-amber-600' : ''}`} />
                  </button>
                  <button
                    onClick={() => onToggleBookmark(item.id)}
                    className="p-2 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                    aria-label="बुकमार्क"
                  >
                    <Bookmark
                      className={`w-4 h-4 ${item.bookmarked ? 'fill-amber-500 text-amber-500' : ''}`}
                    />
                  </button>
                  <button
                    onClick={() => onDeleteLesson(item.id)}
                    className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                    aria-label="हटाएँ"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

interface ProfileViewProps {
  preferences: UserPreferences;
  stats: UserStats;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onUpdateDailyGoal: (goal: number) => void;
  onStartTopicLesson: (question: string, subject: string) => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  preferences,
  stats,
  onUpdatePreferences,
  onUpdateDailyGoal,
  onStartTopicLesson,
}) => {
  const accuracy =
    stats.practiceAttempted > 0
      ? Math.round((stats.practiceCorrect / stats.practiceAttempted) * 100)
      : 0;

  const subjectEntries = Object.entries(stats.subjectStats);
  const weakTopics = subjectEntries
    .map(([sub, val]) => ({
      subject: sub,
      accuracy: val.attempted > 0 ? Math.round((val.correct / val.attempted) * 100) : 70,
      attempted: val.attempted,
    }))
    .sort((a, b) => a.accuracy - b.accuracy)
    .slice(0, 3);

  const maxWeeklyCount = Math.max(...stats.weeklyActivity.map((w) => w.count), 5);

  return (
    <div className="space-y-5">
      {/* Top Profile & Theme Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <img
            src="/src/assets/images/guru_ai_emblem_1796115812468.jpg"
            alt="GURU AI Emblem"
            referrerPolicy="no-referrer"
            className="w-14 h-14 rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
          />
          <div>
            <input
              type="text"
              value={preferences.name}
              onChange={(e) => onUpdatePreferences({ name: e.target.value })}
              aria-label="विद्यार्थी का नाम"
              className="text-lg font-semibold bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none border-b border-transparent focus:border-amber-500"
            />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              व्यक्तिगत शिक्षण योजना · साप्ताहिक प्रगति रिपोर्ट
            </p>
          </div>
        </div>

        <button
          onClick={() =>
            onUpdatePreferences({ theme: preferences.theme === 'dark' ? 'light' : 'dark' })
          }
          className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
        >
          {preferences.theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          <span>{preferences.theme === 'dark' ? 'लाइट थीम' : 'डार्क थीम'}</span>
        </button>
      </div>

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">कुल हल किए सवाल</div>
          <div className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-white mt-1">
            {stats.totalSolved}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">अभ्यास सटीकता</div>
          <div className="text-2xl font-bold font-mono-tabular text-emerald-700 dark:text-emerald-400 mt-1">
            {accuracy}%
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <Flame className="w-3.5 h-3.5 text-amber-600" />
            <span>लगातार अध्ययन</span>
          </div>
          <div className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-white mt-1">
            {stats.streakDays} दिन
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <Target className="w-3.5 h-3.5 text-sky-600" />
            <span>दैनिक लक्ष्य</span>
          </div>
          <div className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-white mt-1">
            {stats.todaySolved} / {stats.dailyGoal}
          </div>
        </div>
      </div>

      {/* Weekly Progress Analytics & Personalized Plan */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-600" />
              <span>साप्ताहिक प्रगति रिपोर्ट</span>
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">पिछले 7 दिन</span>
          </div>

          <div className="h-44 flex items-end justify-between gap-2 pt-4">
            {stats.weeklyActivity.map((item) => {
              const hPct = Math.max(10, Math.round((item.count / maxWeeklyCount) * 100));
              return (
                <div key={item.day} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                  <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                    {item.count}
                  </span>
                  <div
                    style={{ height: `${hPct}%` }}
                    className="w-full max-w-[36px] rounded-t-lg bg-emerald-600/85 dark:bg-emerald-500/80 transition-all"
                  />
                  <span className="text-xs text-slate-700 dark:text-slate-300">{item.day}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Weak Topics & Personalized Learning Plan */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            कमज़ोर विषय व व्यक्तिगत योजना
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            आपकी सटीकता के आधार पर इन विषयों को दोहराने की सलाह है:
          </p>

          <div className="space-y-2.5">
            {weakTopics.map((wt) => (
              <div
                key={wt.subject}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
              >
                <div>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {wt.subject}
                  </div>
                  <div className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                    सटीकता: {wt.accuracy}%
                  </div>
                </div>
                <button
                  onClick={() =>
                    onStartTopicLesson(
                      `${wt.subject} के सबसे महत्वपूर्ण बेसिक कॉन्सेप्ट और 1 उदाहरण को ब्लैकबोर्ड पर समझाएँ।`,
                      wt.subject
                    )
                  }
                  className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400"
                >
                  रिवीजन करें
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Learning Preferences */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            समझाने का स्तर (Student Level)
          </label>
          <select
            value={preferences.level}
            onChange={(e) => onUpdatePreferences({ level: e.target.value as StudentLevel })}
            className="mt-1.5 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
          >
            <option value="beginner">शुरुआती (एकदम बेसिक से)</option>
            <option value="intermediate">मध्यम (स्कूल व सामान्य परीक्षा)</option>
            <option value="advanced">उन्नत (तेज़ ट्रिक्स व गहन तर्क)</option>
          </select>
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
            <span>परीक्षा तैयारी मोड</span>
          </label>
          <select
            value={preferences.examMode}
            onChange={(e) => onUpdatePreferences({ examMode: e.target.value as ExamMode })}
            className="mt-1.5 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
          >
            <option value="standard">सामान्य स्कूल एवं गणित मोड</option>
            <option value="up_police">UP Police Reasoning & Maths Mode</option>
          </select>
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex justify-between">
            <span>दैनिक लक्ष्य (सवाल/दिन)</span>
            <span className="font-mono-tabular">{stats.dailyGoal}</span>
          </label>
          <input
            type="range"
            min={3}
            max={20}
            value={stats.dailyGoal}
            onChange={(e) => onUpdateDailyGoal(Number(e.target.value))}
            className="mt-3 w-full accent-emerald-600"
          />
        </div>
      </div>
    </div>
  );
};

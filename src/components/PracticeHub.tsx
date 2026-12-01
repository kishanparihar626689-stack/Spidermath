import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  HelpCircle,
  Loader2,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { SUBJECTS } from '../data/curriculum';
import type { DifficultyLevel, ExamMode, PracticeQuestion } from '../types';
import { MathBlock, MathText } from './MathText';

interface PracticeHubProps {
  initialBaseQuestion?: string;
  initialSubject?: string;
  examMode: ExamMode;
  onToggleExamMode: (mode: ExamMode) => void;
  onRecordPractice: (subject: string, isCorrect: boolean) => void;
  onExplainOnBoard: (question: string, subject: string) => void;
}

type PracticeMode = 'single' | 'daily' | 'mock';

export const PracticeHub: React.FC<PracticeHubProps> = ({
  initialBaseQuestion,
  initialSubject,
  examMode,
  onToggleExamMode,
  onRecordPractice,
  onExplainOnBoard,
}) => {
  const [mode, setMode] = useState<PracticeMode>('single');
  const [subject, setSubject] = useState(initialSubject || 'Percentage');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('Medium');

  const [questions, setQuestions] = useState<PracticeQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [aiFeedback, setAiFeedback] = useState<string | null>(null);
  const [checkingFeedback, setCheckingFeedback] = useState(false);

  // Mock test timer & score
  const [mockSeconds, setMockSeconds] = useState(0);
  const [mockCompleted, setMockCompleted] = useState(false);
  const [mockAnswers, setMockAnswers] = useState<Record<number, number>>({});

  useEffect(() => {
    if (initialSubject) setSubject(initialSubject);
  }, [initialSubject]);

  useEffect(() => {
    if (mode !== 'mock' || questions.length === 0 || mockCompleted) return;
    const timer = setInterval(() => {
      setMockSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [mode, questions.length, mockCompleted]);

  const generateQuestions = async (targetMode: PracticeMode, baseQ?: string) => {
    setMode(targetMode);
    setLoading(true);
    setError(null);
    setQuestions([]);
    setCurrentIdx(0);
    setSelectedOpt(null);
    setShowHint(false);
    setAiFeedback(null);
    setMockCompleted(false);
    setMockAnswers({});
    setMockSeconds(0);

    try {
      const count = targetMode === 'mock' ? 5 : targetMode === 'daily' ? 3 : 3;
      const diff: DifficultyLevel =
        targetMode === 'daily' ? 'Medium' : difficulty;

      const res = await fetch('/api/practice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseQuestion: baseQ,
          subject: targetMode === 'daily' ? 'Quantitative Aptitude' : subject,
          difficulty: diff,
          examMode,
          count,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate practice');
      const list = (data.questions || []).map((q: PracticeQuestion, idx: number) => ({
        ...q,
        id: `pq-${Date.now()}-${idx}`,
      }));
      setQuestions(list);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'अभ्यास प्रश्न बनाने में त्रुटि हुई। कृपया पुनः प्रयास करें।'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialBaseQuestion) {
      generateQuestions('single', initialBaseQuestion);
    }
  }, [initialBaseQuestion]);

  const currentQ = questions[currentIdx];

  const handleSelectOption = async (optIdx: number) => {
    if (!currentQ) return;

    if (mode === 'mock') {
      setMockAnswers((prev) => ({ ...prev, [currentIdx]: optIdx }));
      return;
    }

    if (selectedOpt !== null) return;
    setSelectedOpt(optIdx);
    const isCorrect = optIdx === currentQ.correctIndex;
    onRecordPractice(currentQ.subject || subject, isCorrect);

    // Adaptive difficulty suggestion automatically updates if needed
    setCheckingFeedback(true);
    try {
      const res = await fetch('/api/check-answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: currentQ.question,
          studentAnswer: currentQ.options[optIdx],
          correctAnswer: currentQ.options[currentQ.correctIndex],
        }),
      });
      const data = await res.json();
      if (res.ok && data.feedback) {
        setAiFeedback(data.feedback);
      }
    } catch {
      // silent fallback to local explanation
    } finally {
      setCheckingFeedback(false);
    }
  };

  const handleFinishMock = () => {
    setMockCompleted(true);
    questions.forEach((q, idx) => {
      const ans = mockAnswers[idx];
      if (ans !== undefined) {
        onRecordPractice(q.subject || subject, ans === q.correctIndex);
      }
    });
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const mockScore = questions.reduce(
    (acc, q, idx) => (mockAnswers[idx] === q.correctIndex ? acc + 1 : acc),
    0
  );

  return (
    <div className="space-y-5">
      {/* Header & Configuration Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              इंटरैक्टिव अभ्यास व परीक्षा तैयारी
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              एक बार में एक सवाल, संकेत (Hint), गलती विश्लेषण और मॉक टेस्ट
            </p>
          </div>

          <button
            onClick={() =>
              onToggleExamMode(examMode === 'up_police' ? 'standard' : 'up_police')
            }
            className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              examMode === 'up_police'
                ? 'bg-amber-500 border-amber-500 text-slate-950'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{examMode === 'up_police' ? 'UP Police Mode: चालू' : 'UP Police Mode चुनें'}</span>
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
          <button
            onClick={() => setMode('single')}
            className={`py-2 px-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
              mode === 'single'
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            विषय अभ्यास
          </button>
          <button
            onClick={() => generateQuestions('daily')}
            className={`py-2 px-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
              mode === 'daily'
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            दैनिक चुनौती
          </button>
          <button
            onClick={() => setMode('mock')}
            className={`py-2 px-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
              mode === 'mock'
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            मॉक टेस्ट (5 प्रश्न)
          </button>
        </div>

        {/* Subject & Difficulty Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-5">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">विषय चुनें</label>
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
            >
              {SUBJECTS.map((s) => (
                <option key={s.id} value={s.nameEn}>
                  {s.nameHi} · {s.nameEn}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-4">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">कठिनाई स्तर</label>
            <div className="mt-1 grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
              {(['Easy', 'Medium', 'Hard'] as DifficultyLevel[]).map((d) => (
                <button
                  key={d}
                  onClick={() => setDifficulty(d)}
                  className={`py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    difficulty === d
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {d === 'Easy' ? 'आसान' : d === 'Medium' ? 'मध्यम' : 'कठिन'}
                </button>
              ))}
            </div>
          </div>

          <div className="sm:col-span-3">
            <button
              onClick={() => generateQuestions(mode)}
              disabled={loading}
              className="w-full min-h-[42px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              <span>{mode === 'mock' ? 'टेस्ट शुरू करें' : 'सवाल लाएँ'}</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-amber-600 mx-auto" />
          <p className="text-sm text-slate-600 dark:text-slate-300">
            गुरु जी आपके स्तर के अनुसार अभ्यास प्रश्न तैयार कर रहे हैं...
          </p>
        </div>
      )}

      {/* Mock Test Summary Screen */}
      {!loading && mode === 'mock' && mockCompleted && questions.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center">
                <Award className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  मॉक टेस्ट परिणाम: {mockScore} / {questions.length}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                  सटीकता: {Math.round((mockScore / questions.length) * 100)}% · समय: {formatTimer(mockSeconds)}
                </p>
              </div>
            </div>

            <button
              onClick={() => generateQuestions('mock')}
              className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-semibold flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>नया मॉक टेस्ट</span>
            </button>
          </div>

          <div className="space-y-3">
            {questions.map((q, idx) => {
              const chosen = mockAnswers[idx];
              const right = chosen === q.correctIndex;
              return (
                <div
                  key={q.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-500">प्रश्न {idx + 1}</span>
                    <span className={right ? 'text-emerald-600 font-semibold' : 'text-rose-600 font-semibold'}>
                      {right ? '✓ सही' : '✗ गलत / छूटा'}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    <MathText text={q.question} />
                  </p>
                  <div className="text-xs text-emerald-700 dark:text-emerald-400">
                    सही उत्तर: {q.options[q.correctIndex]}
                  </div>
                  <button
                    onClick={() => onExplainOnBoard(q.question, q.subject || subject)}
                    className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline flex items-center gap-1"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>ब्लैकबोर्ड पर हल देखें</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Active Single / Daily / Mock Question Card */}
      {!loading && currentQ && !(mode === 'mock' && mockCompleted) && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-amber-700 dark:text-amber-400">
                प्रश्न {currentIdx + 1} / {questions.length}
              </span>
              <span aria-hidden="true">·</span>
              <span>{currentQ.subject}</span>
              <span aria-hidden="true">·</span>
              <span>{currentQ.difficulty}</span>
            </div>

            {mode === 'mock' && (
              <div className="flex items-center gap-1.5 font-mono-tabular text-slate-700 dark:text-slate-200 font-semibold">
                <Clock className="w-3.5 h-3.5 text-amber-600" />
                <span>{formatTimer(mockSeconds)}</span>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <h3 className="text-base sm:text-lg font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
              <MathText text={currentQ.question} />
            </h3>
            {currentQ.latex && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 overflow-x-auto">
                <MathBlock latex={currentQ.latex} />
              </div>
            )}
          </div>

          {/* Options */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {currentQ.options.map((opt, idx) => {
              const isSelected = mode === 'mock' ? mockAnswers[currentIdx] === idx : selectedOpt === idx;
              const isRevealed = mode !== 'mock' && selectedOpt !== null;
              const isCorrect = idx === currentQ.correctIndex;

              let cls =
                'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 hover:border-amber-500 text-slate-900 dark:text-slate-100';
              if (mode === 'mock' && isSelected) {
                cls = 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-slate-900 dark:text-amber-100';
              } else if (isRevealed) {
                if (isCorrect) {
                  cls = 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-100';
                } else if (isSelected) {
                  cls = 'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-100';
                }
              }

              return (
                <button
                  key={idx}
                  onClick={() => handleSelectOption(idx)}
                  className={`min-h-[48px] px-4 py-3 rounded-xl border text-left text-sm font-medium flex items-center justify-between gap-2 transition-colors ${cls}`}
                >
                  <span>
                    <span className="font-mono-tabular text-xs opacity-65 mr-2">
                      {String.fromCharCode(65 + idx)}.
                    </span>
                    <MathText text={opt} />
                  </span>
                  {isRevealed && isCorrect && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                  {isRevealed && isSelected && !isCorrect && <XCircle className="w-4 h-4 text-rose-600 shrink-0" />}
                </button>
              );
            })}
          </div>

          {/* Hint & Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2">
              {mode !== 'mock' && (
                <button
                  onClick={() => setShowHint((v) => !v)}
                  className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5"
                >
                  <HelpCircle className="w-4 h-4 text-amber-600" />
                  <span>{showHint ? 'संकेत छुपाएँ' : 'संकेत (Hint) देखें'}</span>
                </button>
              )}

              <button
                onClick={() => onExplainOnBoard(currentQ.question, currentQ.subject || subject)}
                className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5"
              >
                <Sparkles className="w-4 h-4 text-emerald-600" />
                <span>ब्लैकबोर्ड पर समझें</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              {currentIdx < questions.length - 1 ? (
                <button
                  onClick={() => {
                    setCurrentIdx((i) => i + 1);
                    setSelectedOpt(null);
                    setShowHint(false);
                    setAiFeedback(null);
                  }}
                  className="min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs sm:text-sm font-semibold flex items-center gap-1.5"
                >
                  <span>अगला सवाल</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : mode === 'mock' ? (
                <button
                  onClick={handleFinishMock}
                  className="min-h-[42px] px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-semibold"
                >
                  मॉक टेस्ट सबमिट करें
                </button>
              ) : (
                <button
                  onClick={() => generateQuestions(mode)}
                  className="min-h-[42px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>नए सवाल लाएँ</span>
                </button>
              )}
            </div>
          </div>

          {showHint && (
            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
              <span className="font-semibold">संकेत: </span>
              <MathText text={currentQ.hint} />
            </div>
          )}

          {/* Post-Answer Step-by-Step Solution & AI Feedback */}
          {mode !== 'mock' && selectedOpt !== null && (
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {checkingFeedback
                  ? 'गुरु जी आपका उत्तर जांच रहे हैं...'
                  : aiFeedback || (selectedOpt === currentQ.correctIndex ? 'शाबाश! बिल्कुल सही उत्तर।' : 'आइए देखते हैं सही तरीका:')}
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">चरण-दर-चरण हल:</div>
                {currentQ.stepByStepSolution.map((st, i) => (
                  <div key={i} className="text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                    {i + 1}. <MathText text={st} />
                  </div>
                ))}
              </div>

              <div className="text-xs text-rose-700 dark:text-rose-300 pt-1 border-t border-slate-200 dark:border-slate-800">
                <span className="font-semibold">सावधानी: </span>
                {currentQ.mistakeExplanation}
              </div>
            </div>
          )}
        </div>
      )}

      {!loading && questions.length === 0 && !error && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            अभ्यास शुरू करने के लिए ऊपर विषय और कठिनाई स्तर चुनकर <strong>&ldquo;सवाल लाएँ&rdquo;</strong> पर क्लिक करें।
          </p>
        </div>
      )}
    </div>
  );
};

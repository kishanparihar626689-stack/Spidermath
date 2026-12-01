import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Camera,
  ChevronRight,
  Clock,
  Flame,
  GraduationCap,
  History,
  Home,
  ImagePlus,
  Loader2,
  MessageSquarePlus,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  Target,
  User,
} from 'lucide-react';
import { DigitalBlackboard } from './components/DigitalBlackboard';
import { HistoryView, ProfileView } from './components/HistoryAndProfile';
import { LearningTools } from './components/LearningTools';
import { MathText } from './components/MathText';
import { PracticeHub } from './components/PracticeHub';
import { SmartCameraModal } from './components/SmartCameraModal';
import { SAMPLE_LESSON, SUBJECTS, UP_POLICE_PROMPTS } from './data/curriculum';
import type {
  BlackboardStep,
  ExamMode,
  LiveBoardItem,
  MainTab,
  TeachingLesson,
  UserPreferences,
  UserStats,
} from './types';
import { initPersistentMic, unlockOutputAudio } from './utils/liveAudio';
import {
  loadLessons,
  loadPreferences,
  loadStats,
  saveLessons,
  savePreferences,
  saveStats,
} from './utils/storage';

export default function App() {
  const [activeTab, setActiveTab] = useState<MainTab>('home');
  const [lessons, setLessons] = useState<TeachingLesson[]>(() => loadLessons());
  const [activeLesson, setActiveLesson] = useState<TeachingLesson>(() => loadLessons()[0] || SAMPLE_LESSON);
  const [preferences, setPreferences] = useState<UserPreferences>(() => loadPreferences());
  const [stats, setStats] = useState<UserStats>(() => loadStats());

  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [cameraModalMode, setCameraModalMode] = useState<'camera' | 'upload' | 'ask'>('camera');

  const [teachingLoading, setTeachingLoading] = useState(false);
  const [teachingError, setTeachingError] = useState<string | null>(null);
  const [autoStartSignal, setAutoStartSignal] = useState(0);
  const [ocrPending, setOcrPending] = useState(false);
  const [learnSubTab, setLearnSubTab] = useState<'board' | 'subjects' | 'tools'>('board');

  const [subjectCategoryFilter, setSubjectCategoryFilter] = useState<'All' | 'Mathematics' | 'Aptitude' | 'Reasoning'>('All');
  const [practiceSeed, setPracticeSeed] = useState<{ question?: string; subject?: string } | null>(null);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (preferences.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    savePreferences(preferences);
  }, [preferences]);

  useEffect(() => {
    saveLessons(lessons);
  }, [lessons]);

  useEffect(() => {
    saveStats(stats);
  }, [stats]);

  // Ask for mic access once when the app opens and keep it alive hands-free
  useEffect(() => {
    void initPersistentMic(false);
  }, []);

  const updatePreferences = (patch: Partial<UserPreferences>) => {
    setPreferences((prev) => ({ ...prev, ...patch }));
  };

  const quickFileRef = useRef<HTMLInputElement | null>(null);
  const startedLessonIdsRef = useRef<Set<string>>(new Set());
  const latestLessonIdRef = useRef<string>(activeLesson.id);

  // Preserve completed board when navigating away from the classroom tab
  useEffect(() => {
    if (activeTab !== 'learn' || learnSubTab !== 'board') {
      setAutoStartSignal(0);
    }
  }, [activeTab, learnSubTab]);

  const openBlackboardClassroom = (targetLesson?: TeachingLesson) => {
    unlockOutputAudio();
    const chosen = targetLesson || activeLesson;
    latestLessonIdRef.current = chosen.id;
    setOcrPending(false);
    if (targetLesson) {
      setActiveLesson(targetLesson);
    }
    setActiveTab('learn');
    setLearnSubTab('board');
    if (chosen.steps.length === 0 || !startedLessonIdsRef.current.has(chosen.id)) {
      startedLessonIdsRef.current.add(chosen.id);
      setAutoStartSignal((n) => n + 1);
    }
  };

  const openModal = (mode: 'camera' | 'upload' | 'ask') => {
    unlockOutputAudio();
    setCameraModalMode(mode);
    setCameraModalOpen(true);
  };

  const handleQuickFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    unlockOutputAudio();
    const encoded = await Promise.all(
      Array.from(files).map(
        (file) =>
          new Promise<{ data: string; mimeType: string }>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (ev) => {
              const src = ev.target?.result as string;
              const img = new Image();
              img.onload = () => {
                const maxDim = 768;
                const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
                const canvas = document.createElement('canvas');
                canvas.width = Math.round(img.width * scale);
                canvas.height = Math.round(img.height * scale);
                const ctx = canvas.getContext('2d');
                if (!ctx) {
                  reject(new Error('Canvas error'));
                  return;
                }
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
                resolve({ data: dataUrl.split(',')[1] || '', mimeType: 'image/jpeg' });
              };
              img.onerror = () => reject(new Error('Image load failed'));
              img.src = src;
            };
            reader.onerror = () => reject(new Error('File read failed'));
            reader.readAsDataURL(file);
          })
      )
    );
    await handleSolveQuestion({
      question: '',
      subject: 'Auto-detect',
      images: encoded,
    });
  };

  const handleLiveItemsChange = (lessonId: string, items: LiveBoardItem[]) => {
    const steps: BlackboardStep[] = [];
    let currentStep: BlackboardStep | null = null;
    let finalAnswerText = '';
    let finalAnswerLatex = '';

    for (const item of items) {
      if (item.isMethodDivider || item.heading) {
        if (currentStep) steps.push(currentStep);
        currentStep = {
          stepNumber: steps.length + 1,
          title: item.heading || `चरण ${steps.length + 1}`,
          chalkLines: [],
          teacherExplanation: '',
        };
      }
      if (!currentStep) {
        currentStep = {
          stepNumber: steps.length + 1,
          title: `चरण ${steps.length + 1}`,
          chalkLines: [],
          teacherExplanation: '',
        };
      }
      if (item.text || item.latex) {
        currentStep.chalkLines.push({
          text: item.text,
          latex: item.latex,
          style: item.style,
        });
      }
      if (item.style === 'result') {
        finalAnswerText = item.text || finalAnswerText;
        finalAnswerLatex = item.latex || finalAnswerLatex;
      }
    }
    if (currentStep && currentStep.chalkLines.length > 0) {
      steps.push(currentStep);
    }

    setLessons((prev) =>
      prev.map((l) =>
        l.id === lessonId
          ? {
              ...l,
              steps,
              finalAnswerText: finalAnswerText || l.finalAnswerText,
              finalAnswerLatex: finalAnswerLatex || l.finalAnswerLatex,
            }
          : l
      )
    );
    setActiveLesson((prev) =>
      prev.id === lessonId
        ? {
            ...prev,
            steps,
            finalAnswerText: finalAnswerText || prev.finalAnswerText,
            finalAnswerLatex: finalAnswerLatex || prev.finalAnswerLatex,
          }
        : prev
    );
  };

  const handleSolveQuestion = async (payload: {
    question: string;
    subject: string;
    images?: Array<{ data: string; mimeType: string }>;
  }) => {
    unlockOutputAudio();
    setTeachingLoading(false);
    setTeachingError(null);

    const lessonId = `lesson-${Date.now()}`;
    latestLessonIdRef.current = lessonId;
    const initialSubject =
      payload.subject && payload.subject !== 'Auto-detect' ? payload.subject : 'Mathematics';
    const needsPhotoOcr = Boolean(
      payload.images && payload.images.length > 0 && !payload.question.trim()
    );

    const newLesson: TeachingLesson = {
      id: lessonId,
      createdAt: Date.now(),
      originalQuestion: payload.question || 'फ़ोटो प्रश्न',
      detectedQuestion: payload.question.trim() || 'फ़ोटो से प्रश्न पढ़ा जा रहा है...',
      subject: initialSubject,
      topic: 'लाइव कक्षा',
      level: preferences.level,
      examMode: preferences.examMode,
      conceptSummary: '',
      realLifeExample: '',
      formulaUsed: {
        name: initialSubject,
        latex: '',
        whyUsed: '',
      },
      steps: [],
      alternativeMethod: { title: '', explanation: '', steps: [] },
      commonMistakes: [],
      understandingCheck: { question: '', options: [], correctIndex: 0, explanation: '' },
      finalAnswerText: '',
      finalAnswerLatex: '',
      bookmarked: false,
      liveImages: payload.images,
    };

    startedLessonIdsRef.current.add(lessonId);
    setOcrPending(needsPhotoOcr);
    setActiveLesson(newLesson);
    setLessons((prev) => [newLesson, ...prev]);
    setActiveTab('learn');
    setLearnSubTab('board');
    setAutoStartSignal((n) => n + 1);

    // Update daily & subject stats immediately
    setStats((prev) => {
      const prevSubj = prev.subjectStats[initialSubject] || {
        attempted: 0,
        correct: 0,
        lessonsViewed: 0,
      };
      const nextWeekly = [...prev.weeklyActivity];
      if (nextWeekly.length > 0) {
        const last = nextWeekly[nextWeekly.length - 1];
        nextWeekly[nextWeekly.length - 1] = { ...last, count: last.count + 1 };
      }
      return {
        ...prev,
        totalSolved: prev.totalSolved + 1,
        todaySolved: prev.todaySolved + 1,
        subjectStats: {
          ...prev.subjectStats,
          [initialSubject]: { ...prevSubj, lessonsViewed: prevSubj.lessonsViewed + 1 },
        },
        weeklyActivity: nextWeekly,
      };
    });

    // Run fast OCR (~1s) BEFORE Live starts so Sir/Ma'am always receives the exact question text
    if (needsPhotoOcr && payload.images) {
      try {
        const res = await fetch('/api/ocr', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ images: payload.images }),
        });
        if (res.ok) {
          const ocrData = (await res.json()) as {
            extractedQuestion?: string;
            detectedSubject?: string;
          };
          if (ocrData?.extractedQuestion && latestLessonIdRef.current === lessonId) {
            const cleanQ = ocrData.extractedQuestion;
            const cleanSubj = ocrData.detectedSubject || initialSubject;
            setActiveLesson((prev) =>
              prev.id === lessonId
                ? { ...prev, detectedQuestion: cleanQ, originalQuestion: cleanQ, subject: cleanSubj }
                : prev
            );
            setLessons((prev) =>
              prev.map((l) =>
                l.id === lessonId
                  ? { ...l, detectedQuestion: cleanQ, originalQuestion: cleanQ, subject: cleanSubj }
                  : l
              )
            );
          }
        }
      } catch {
        // Fallback: Live session will still receive attached images directly
      } finally {
        if (latestLessonIdRef.current === lessonId) {
          setOcrPending(false);
        }
      }
    }
  };

  const handleToggleBookmark = (lessonId: string) => {
    setLessons((prev) =>
      prev.map((l) => (l.id === lessonId ? { ...l, bookmarked: !l.bookmarked } : l))
    );
    if (activeLesson.id === lessonId) {
      setActiveLesson((prev) => ({ ...prev, bookmarked: !prev.bookmarked }));
    }
  };

  const handleSaveNote = (lessonId: string, note: string) => {
    setLessons((prev) =>
      prev.map((l) => (l.id === lessonId ? { ...l, offlineNote: note } : l))
    );
    if (activeLesson.id === lessonId) {
      setActiveLesson((prev) => ({ ...prev, offlineNote: note }));
    }
  };

  const handleDeleteLesson = (lessonId: string) => {
    setLessons((prev) => {
      const remaining = prev.filter((l) => l.id !== lessonId);
      return remaining.length > 0 ? remaining : [SAMPLE_LESSON];
    });
  };

  const handleRecordPractice = (subj: string, isCorrect: boolean) => {
    setStats((prev) => {
      const prevSubj = prev.subjectStats[subj] || { attempted: 0, correct: 0, lessonsViewed: 0 };
      return {
        ...prev,
        practiceAttempted: prev.practiceAttempted + 1,
        practiceCorrect: prev.practiceCorrect + (isCorrect ? 1 : 0),
        todaySolved: prev.todaySolved + 1,
        subjectStats: {
          ...prev.subjectStats,
          [subj]: {
            ...prevSubj,
            attempted: prevSubj.attempted + 1,
            correct: prevSubj.correct + (isCorrect ? 1 : 0),
          },
        },
      };
    });
  };

  const dailyPct = Math.min(100, Math.round((stats.todaySolved / Math.max(1, stats.dailyGoal)) * 100));
  const filteredSubjects =
    subjectCategoryFilter === 'All'
      ? SUBJECTS
      : SUBJECTS.filter((s) => s.category === subjectCategoryFilter);

  const navItems: Array<{ id: MainTab; label: string; icon: React.FC<{ className?: string }> }> = [
    { id: 'home', label: 'होम', icon: Home },
    { id: 'learn', label: 'सीखें', icon: GraduationCap },
    { id: 'practice', label: 'अभ्यास', icon: Target },
    { id: 'history', label: 'इतिहास', icon: History },
    { id: 'profile', label: 'प्रोफ़ाइल', icon: User },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA] dark:bg-[#0B1117] text-[#0F172A] dark:text-[#F1F5F9]">
      {/* TOP BAR (Strict 3-Zone Contract: Brand — Nav Links — Primary CTA) */}
      <header className="sticky top-0 z-30 h-14 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            onClick={() => setActiveTab('home')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            GURU AI
          </button>

          {/* Zone 2: Desktop Single-Line Navigation Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() =>
                  item.id === 'learn' ? openBlackboardClassroom() : setActiveTab(item.id)
                }
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  activeTab === item.id
                    ? 'border-amber-600 text-slate-900 dark:text-white font-semibold'
                    : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            <button
              onClick={() => openModal('camera')}
              className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors"
            >
              <Camera className="w-4 h-4" />
              <span>सवाल स्कैन करें</span>
            </button>
          </div>
        </div>
      </header>

      {/* MAIN RESPONSIVE WORKSPACE */}
      <main
        className={
          activeTab === 'learn' && learnSubTab === 'board'
            ? 'flex-1 w-full flex flex-col px-2 sm:px-3 pt-2 pb-[4.5rem] md:pb-3'
            : 'flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-10'
        }
      >
        {/* HOME TAB */}
        {activeTab === 'home' && (
          <div className="space-y-6">
            {/* Greeting & Quick Preferences Row */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                  नमस्ते, {preferences.name}! आज क्या सीखें?
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
                  हर सवाल का जवाब नहीं, हर सवाल की समझ।
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() =>
                    updatePreferences({
                      examMode: preferences.examMode === 'up_police' ? 'standard' : 'up_police',
                    })
                  }
                  className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    preferences.examMode === 'up_police'
                      ? 'bg-amber-500 border-amber-500 text-slate-950'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{preferences.examMode === 'up_police' ? 'UP Police Mode: चालू' : 'UP Police Mode'}</span>
                </button>

                <button
                  onClick={() =>
                    updatePreferences({ theme: preferences.theme === 'dark' ? 'light' : 'dark' })
                  }
                  className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-center text-slate-700 dark:text-slate-200"
                  aria-label="थीम बदलें"
                >
                  {preferences.theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Hero Split: Dominant Action Card + Classroom Chalkboard Visual */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-7 flex flex-col justify-between gap-5">
                <div className="space-y-2.5">
                  <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    इंटरैक्टिव हिंदी डिजिटल ब्लैकबोर्ड शिक्षक
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white leading-tight [text-wrap:balance]">
                    किताब या कॉपी का कोई भी सवाल स्कैन करें, गुरु जी ब्लैकबोर्ड पर समझाएंगे
                  </h2>
                  <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                    सीधा उत्तर नहीं—पहले कॉन्सेप्ट, फिर सूत्र का कारण, और हर चरण को चॉक-बोर्ड पर लिखकर व बोलकर समझाया जाता है।
                  </p>
                </div>

                {/* Primary Focal CTA + Secondary Actions */}
                <div className="space-y-3">
                  <button
                    onClick={() => openModal('camera')}
                    className="w-full min-h-[56px] px-6 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-base font-semibold flex items-center justify-center gap-2.5 shadow-sm active:scale-[0.99] transition-all"
                  >
                    <Camera className="w-5 h-5" />
                    <span>सवाल स्कैन करें (स्मार्ट कैमरा)</span>
                  </button>

                  <div className="grid grid-cols-2 gap-3">
                    <input
                      ref={quickFileRef}
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={(e) => {
                        void handleQuickFileUpload(e.target.files);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                    <button
                      onClick={() => quickFileRef.current?.click()}
                      className="min-h-[48px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-medium flex items-center justify-center gap-2 transition-colors"
                    >
                      <ImagePlus className="w-4 h-4 text-amber-600" />
                      <span>गैलरी से फ़ोटो चुनें</span>
                    </button>
                    <button
                      onClick={() => openModal('ask')}
                      className="min-h-[48px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-medium flex items-center justify-center gap-2 transition-colors"
                    >
                      <MessageSquarePlus className="w-4 h-4 text-sky-600" />
                      <span>गुरु जी से पूछें</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 relative rounded-3xl overflow-hidden border border-slate-200 dark:border-slate-800 min-h-[240px]">
                <img
                  src="/src/assets/images/classroom_chalk_hero_1796115814527.jpg"
                  alt="Classroom Slate Blackboard"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent p-5 flex flex-col justify-end text-white">
                  <div className="text-xs font-chalk text-amber-300 mb-1">डिजिटल कक्षा तैयार है</div>
                  <div className="text-base font-semibold leading-snug">
                    19 गणित व रीजनिंग विषयों पर चरण-दर-चरण लाइव समाधान और हिंदी वॉइस टीचर
                  </div>
                  <button
                    onClick={() => openBlackboardClassroom()}
                    className="mt-3 self-start px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                  >
                    <span>डिजिटल ब्लैकबोर्ड खोलें</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Continue Learning + Daily Progress Strip */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Continue Learning */}
              <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                    सीखना जारी रखें (Continue Learning)
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {activeLesson.subject} · {activeLesson.topic}
                  </span>
                </div>

                <div className="text-base font-medium text-slate-900 dark:text-slate-100 line-clamp-2">
                  <MathText text={activeLesson.detectedQuestion} />
                </div>

                <div className="flex items-center justify-between pt-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {activeLesson.steps.length} चरण ब्लैकबोर्ड पाठ
                  </span>
                  <button
                    onClick={() => openBlackboardClassroom()}
                    className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-semibold flex items-center gap-1.5"
                  >
                    <span>कक्षा में लौटें</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Daily Progress */}
              <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    आज की प्रगति (Daily Progress)
                  </div>
                  <div className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-white">
                    {stats.todaySolved} / {stats.dailyGoal} सवाल
                  </div>
                  <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                    <span className="flex items-center gap-1">
                      <Flame className="w-3.5 h-3.5 text-amber-600" />
                      {stats.streakDays} दिन स्ट्रीक
                    </span>
                    <span>·</span>
                    <span className="font-mono-tabular">
                      सटीकता:{' '}
                      {stats.practiceAttempted > 0
                        ? Math.round((stats.practiceCorrect / stats.practiceAttempted) * 100)
                        : 0}
                      %
                    </span>
                  </div>
                </div>

                {/* Circular SVG Progress Ring */}
                <div className="relative w-20 h-20 shrink-0 flex items-center justify-center">
                  <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80">
                    <circle
                      cx="40"
                      cy="40"
                      r="32"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="7"
                      className="text-slate-200 dark:text-slate-800"
                    />
                    <circle
                      cx="40"
                      cy="40"
                      r="32"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="7"
                      strokeLinecap="round"
                      strokeDasharray={2 * Math.PI * 32}
                      strokeDashoffset={2 * Math.PI * 32 * (1 - dailyPct / 100)}
                      className="text-emerald-600 dark:text-emerald-400 transition-all duration-500"
                    />
                  </svg>
                  <span className="absolute text-sm font-bold font-mono-tabular text-slate-900 dark:text-white">
                    {dailyPct}%
                  </span>
                </div>
              </div>
            </div>

            {/* UP Police Mode Spotlight OR Recent Questions */}
            {preferences.examMode === 'up_police' && (
              <div className="bg-amber-50/70 dark:bg-slate-900 border border-amber-200 dark:border-amber-800/70 rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-300">
                    <ShieldCheck className="w-4 h-4" />
                    <span>UP Police गणित एवं रीजनिंग विशेष प्रश्न</span>
                  </div>
                  <span className="text-xs text-amber-800/80 dark:text-amber-400/80">1-क्लिक ब्लैकबोर्ड हल</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {UP_POLICE_PROMPTS.map((q, idx) => (
                    <button
                      key={idx}
                      onClick={() => handleSolveQuestion({ question: q, subject: 'Quantitative Aptitude' })}
                      className="p-3 rounded-xl bg-white dark:bg-slate-950 border border-amber-200/80 dark:border-slate-800 text-left text-xs sm:text-sm text-slate-800 dark:text-slate-200 hover:border-amber-500 transition-colors"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Recent Questions */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-slate-500" />
                  <span>हाल ही के सवाल (Recent Questions)</span>
                </h3>
                <button
                  onClick={() => setActiveTab('history')}
                  className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                >
                  सभी देखें
                </button>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {lessons.slice(0, 4).map((l) => (
                  <button
                    key={l.id}
                    onClick={() => openBlackboardClassroom(l)}
                    className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-xl px-2 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {l.subject} · {l.topic}
                      </div>
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        <MathText text={l.detectedQuestion} />
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* LEARN TAB (FULL-SCREEN CLEAN CLASSROOM + SUBJECTS + TOOLS) */}
        {activeTab === 'learn' && (
          <div className="flex-1 flex flex-col gap-2">
            {/* Compact Workspace Switcher */}
            <div className="flex items-center justify-between gap-2 shrink-0">
              <div className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-slate-200/75 dark:bg-slate-800/90">
                <button
                  onClick={() => setLearnSubTab('board')}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    learnSubTab === 'board'
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  ब्लैकबोर्ड
                </button>
                <button
                  onClick={() => setLearnSubTab('subjects')}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    learnSubTab === 'subjects'
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  19 विषय
                </button>
                <button
                  onClick={() => setLearnSubTab('tools')}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    learnSubTab === 'tools'
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  टूल्स
                </button>
              </div>
            </div>

            {learnSubTab === 'board' && (
              <div className="flex-1 flex flex-col">
                {teachingLoading && (
                  <div className="flex-1 chalkboard-surface rounded-2xl border-[6px] border-[#6B4423] p-10 flex flex-col items-center justify-center text-center text-white space-y-3">
                    <Loader2 className="w-9 h-9 animate-spin text-amber-300 mx-auto" />
                    <div className="font-chalk text-xl text-amber-200">
                      मैम ब्लैकबोर्ड पर लिखना शुरू कर रही हैं...
                    </div>
                  </div>
                )}

                {teachingError && (
                  <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-sm text-rose-700 dark:text-rose-300">{teachingError}</span>
                    <button
                      onClick={() => openModal('ask')}
                      className="px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold"
                    >
                      दोबारा पूछें
                    </button>
                  </div>
                )}

                {!teachingLoading && (
                  <DigitalBlackboard
                    lesson={activeLesson}
                    autoStartSignal={autoStartSignal}
                    isOcrPending={ocrPending}
                    preferences={preferences}
                    onUpdatePreferences={updatePreferences}
                    onLiveItemsChange={handleLiveItemsChange}
                  />
                )}
              </div>
            )}

            {learnSubTab === 'subjects' && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-emerald-600" />
                      <span>सभी 19 विषय (गणित, रीजनिंग एवं अभियोग्यता)</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      किसी भी विषय पर क्लिक करके गुरु जी से उसका मुख्य सवाल ब्लैकबोर्ड पर समझें
                    </p>
                  </div>

                  <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                    {(['All', 'Mathematics', 'Aptitude', 'Reasoning'] as const).map((cat) => (
                      <button
                        key={cat}
                        onClick={() => setSubjectCategoryFilter(cat)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                          subjectCategoryFilter === cat
                            ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {cat === 'All'
                          ? 'सभी (19)'
                          : cat === 'Mathematics'
                          ? 'गणित'
                          : cat === 'Aptitude'
                          ? 'अभियोग्यता'
                          : 'रीजनिंग'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {filteredSubjects.map((sub) => (
                    <button
                      key={sub.id}
                      onClick={() =>
                        handleSolveQuestion({
                          question: sub.sampleQuestion,
                          subject: sub.nameEn,
                        })
                      }
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 hover:border-emerald-600 dark:hover:border-emerald-500 text-left flex flex-col justify-between gap-2 transition-colors"
                    >
                      <div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {sub.category} · {sub.nameEn}
                        </div>
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                          {sub.nameHi}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">
                          <MathText text={sub.sampleQuestion} />
                        </p>
                      </div>
                      <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1 pt-1">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>ब्लैकबोर्ड पर सीखें</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {learnSubTab === 'tools' && (
              <LearningTools
                onAskTeacherQuestion={(q, subj) =>
                  handleSolveQuestion({ question: q, subject: subj })
                }
              />
            )}
          </div>
        )}

        {/* PRACTICE TAB */}
        {activeTab === 'practice' && (
          <PracticeHub
            initialBaseQuestion={practiceSeed?.question}
            initialSubject={practiceSeed?.subject}
            examMode={preferences.examMode}
            onToggleExamMode={(mode: ExamMode) => updatePreferences({ examMode: mode })}
            onRecordPractice={handleRecordPractice}
            onExplainOnBoard={(question, subject) =>
              handleSolveQuestion({ question, subject })
            }
          />
        )}

        {/* HISTORY TAB */}
        {activeTab === 'history' && (
          <HistoryView
            lessons={lessons}
            onOpenLesson={(l) => openBlackboardClassroom(l)}
            onToggleBookmark={handleToggleBookmark}
            onSaveNote={handleSaveNote}
            onDeleteLesson={handleDeleteLesson}
          />
        )}

        {/* PROFILE TAB */}
        {activeTab === 'profile' && (
          <ProfileView
            preferences={preferences}
            stats={stats}
            onUpdatePreferences={updatePreferences}
            onUpdateDailyGoal={(goal) => setStats((prev) => ({ ...prev, dailyGoal: goal }))}
            onStartTopicLesson={(question, subject) =>
              handleSolveQuestion({ question, subject })
            }
          />
        )}
      </main>

      {/* MOBILE BOTTOM NAVIGATION (5 Tabs: Home, Learn, Practice, History, Profile) */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 items-center"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() =>
                item.id === 'learn' ? openBlackboardClassroom() : setActiveTab(item.id)
              }
              className={`h-full flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active
                  ? 'text-emerald-700 dark:text-amber-400 font-semibold'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[11px] leading-tight whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* SMART QUESTION CAMERA / UPLOAD / ASK MODAL */}
      <SmartCameraModal
        isOpen={cameraModalOpen}
        initialMode={cameraModalMode}
        onClose={() => setCameraModalOpen(false)}
        onSolveQuestion={handleSolveQuestion}
      />
    </div>
  );
}

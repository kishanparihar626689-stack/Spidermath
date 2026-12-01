export type StudentLevel = 'beginner' | 'intermediate' | 'advanced';
export type ExamMode = 'standard' | 'up_police';
export type VoiceGender = 'male' | 'female';
export type DifficultyLevel = 'Easy' | 'Medium' | 'Hard';
export type MainTab = 'home' | 'learn' | 'practice' | 'history' | 'profile';

export type DiagramKind =
  | 'none'
  | 'triangle'
  | 'circle'
  | 'rectangle'
  | 'bar_comparison'
  | 'number_line'
  | 'coordinate_graph'
  | 'venn'
  | 'speed_distance';

export interface ChalkLine {
  text: string;
  latex?: string;
  highlight?: boolean;
  annotation?: string;
  style?: 'normal' | 'formula' | 'result' | 'warning';
}

export interface BlackboardDiagram {
  kind: DiagramKind;
  title?: string;
  labels?: string[];
  values?: number[];
  equation?: string;
}

export interface BlackboardStep {
  stepNumber: number;
  title: string;
  chalkLines: ChalkLine[];
  teacherExplanation: string;
  stepCheckIn?: {
    prompt: string;
    expectedAnswer: string;
  };
  visualCue?: {
    type: 'circle' | 'arrow' | 'underline' | 'box';
    targetIndex: number;
    label?: string;
  };
  diagram?: BlackboardDiagram;
}

export interface TeachingLesson {
  id: string;
  createdAt: number;
  originalQuestion: string;
  detectedQuestion: string;
  subject: string;
  topic: string;
  level: StudentLevel;
  examMode: ExamMode;
  teacherGreeting?: string;
  conceptSummary: string;
  realLifeExample: string;
  formulaUsed: {
    name: string;
    latex: string;
    whyUsed: string;
  };
  steps: BlackboardStep[];
  alternativeMethod: {
    title: string;
    explanation: string;
    steps: Array<{
      text: string;
      latex?: string;
    }>;
  };
  commonMistakes: Array<{
    mistake: string;
    correction: string;
  }>;
  understandingCheck: {
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  };
  finalAnswerText: string;
  finalAnswerLatex: string;
  bookmarked?: boolean;
  offlineNote?: string;
  liveImages?: Array<{ data: string; mimeType: string }>;
}

export interface LiveBoardItem {
  id: string;
  heading?: string;
  text: string;
  latex?: string;
  style?: 'normal' | 'formula' | 'result';
  isMethodDivider?: boolean;
}

export interface PracticeQuestion {
  id: string;
  subject: string;
  topic: string;
  difficulty: DifficultyLevel;
  question: string;
  latex?: string;
  options: string[];
  correctIndex: number;
  hint: string;
  stepByStepSolution: string[];
  mistakeExplanation: string;
}

export interface DoubtMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: number;
}

export interface SubjectInfo {
  id: string;
  nameEn: string;
  nameHi: string;
  category: 'Mathematics' | 'Aptitude' | 'Reasoning';
  sampleQuestion: string;
  keyFormulaLatex: string;
  keyFormulaTitle: string;
}

export interface FormulaItem {
  id: string;
  subject: string;
  titleHi: string;
  titleEn: string;
  latex: string;
  meaningHi: string;
  exampleHi: string;
}

export interface UserStats {
  totalSolved: number;
  practiceAttempted: number;
  practiceCorrect: number;
  dailyGoal: number;
  todaySolved: number;
  streakDays: number;
  lastActiveDate: string;
  subjectStats: Record<string, { attempted: number; correct: number; lessonsViewed: number }>;
  weeklyActivity: Array<{ day: string; count: number; accuracy: number }>;
}

export interface UserPreferences {
  name: string;
  level: StudentLevel;
  examMode: ExamMode;
  voiceGender: VoiceGender;
  voiceSpeed: number;
  theme: 'light' | 'dark';
}

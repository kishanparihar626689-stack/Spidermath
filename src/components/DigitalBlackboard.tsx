import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import type {
  BlackboardDiagram,
  LiveBoardItem,
  TeachingLesson,
  UserPreferences,
  VoiceGender,
} from '../types';
import { MathText } from './MathText';
import { BlackboardDiagramCanvas } from './BlackboardDiagramCanvas';
import { ChalkHandBoard } from './ChalkHandWriter';
import {
  attachLiveMicListener,
  clearOutputAudioQueue,
  detachLiveMicListener,
  getOutputAudioLeadMs,
  playPcm24kChunk,
  unlockOutputAudio,
} from '../utils/liveAudio';

interface DigitalBlackboardProps {
  lesson: TeachingLesson;
  autoStartSignal?: number;
  isOcrPending?: boolean;
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onLiveItemsChange?: (lessonId: string, items: LiveBoardItem[]) => void;
}

function lessonStepsToBoardItems(lesson: TeachingLesson): LiveBoardItem[] {
  const out: LiveBoardItem[] = [];
  for (const st of lesson.steps || []) {
    st.chalkLines.forEach((line, idx) => {
      out.push({
        id: `${lesson.id}-${st.stepNumber}-${idx}`,
        heading: idx === 0 ? st.title : undefined,
        text: line.text,
        latex: line.latex,
        style: line.style === 'result' ? 'result' : line.style === 'formula' ? 'formula' : 'normal',
      });
    });
  }
  if (lesson.finalAnswerText || lesson.finalAnswerLatex) {
    out.push({
      id: `${lesson.id}-final`,
      text: `उत्तर: ${lesson.finalAnswerText || ''}`,
      latex: lesson.finalAnswerLatex || undefined,
      style: 'result',
    });
  }
  return out;
}

export const DigitalBlackboard: React.FC<DigitalBlackboardProps> = ({
  lesson,
  autoStartSignal = 0,
  isOcrPending = false,
  preferences,
  onUpdatePreferences,
  onLiveItemsChange,
}) => {
  const [boardKey, setBoardKey] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Live streaming board state (Ma'am writes lines live while speaking)
  const [liveItems, setLiveItems] = useState<LiveBoardItem[]>(() =>
    autoStartSignal > 0 ? [] : lessonStepsToBoardItems(lesson)
  );
  const [activeDiagram, setActiveDiagram] = useState<BlackboardDiagram | undefined>(() => {
    if (autoStartSignal > 0) return undefined;
    return lesson.steps.find((s) => s.diagram && s.diagram.kind !== 'none')?.diagram;
  });

  // Live Gemini Voice Session state
  const [isLiveActive, setIsLiveActive] = useState(false);
  const [isConnectingLive, setIsConnectingLive] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isMicAttached, setIsMicAttached] = useState(false);
  const [isMuted, setIsMuted] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const fallbackAudioRef = useRef<HTMLAudioElement | null>(null);
  const isPausedRef = useRef(false);
  const isMutedRef = useRef(false);
  const isSpeakingRef = useRef(false);
  const turnCompletedRef = useRef(false);
  const isLessonFinishedRef = useRef(false);
  const userSpokeThisTurnRef = useRef(false);
  const autoContinueCountRef = useRef(0);
  const continueTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduledBoardTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const preparedLessonIdRef = useRef<string | null>(null);
  const pendingStartLessonRef = useRef<{
    question: string;
    images?: Array<{ data: string; mimeType: string }>;
  } | null>(null);
  const lineSeqRef = useRef(0);

  isPausedRef.current = isPaused;
  isMutedRef.current = isMuted;

  // Persist live-written items to lesson history when live mode is active
  useEffect(() => {
    if (autoStartSignal > 0 && liveItems.length > 0) {
      onLiveItemsChange?.(lesson.id, liveItems);
    }
  }, [liveItems, lesson.id, autoStartSignal]);

  const clearContinueTimer = () => {
    if (continueTimerRef.current) {
      clearTimeout(continueTimerRef.current);
      continueTimerRef.current = null;
    }
  };

  const clearScheduledBoardTimers = () => {
    for (const timer of scheduledBoardTimersRef.current) {
      clearTimeout(timer);
    }
    scheduledBoardTimersRef.current.clear();
  };

  const scheduleAutoContinueIfNeeded = () => {
    clearContinueTimer();
    if (
      !wsRef.current ||
      wsRef.current.readyState !== WebSocket.OPEN ||
      isPausedRef.current ||
      isSpeakingRef.current ||
      !turnCompletedRef.current ||
      isLessonFinishedRef.current ||
      userSpokeThisTurnRef.current ||
      autoContinueCountRef.current >= 4
    ) {
      return;
    }

    continueTimerRef.current = setTimeout(() => {
      continueTimerRef.current = null;
      if (
        !wsRef.current ||
        wsRef.current.readyState !== WebSocket.OPEN ||
        isPausedRef.current ||
        isSpeakingRef.current ||
        !turnCompletedRef.current ||
        isLessonFinishedRef.current ||
        userSpokeThisTurnRef.current ||
        autoContinueCountRef.current >= 4
      ) {
        return;
      }

      autoContinueCountRef.current += 1;
      turnCompletedRef.current = false;
      wsRef.current.send(
        JSON.stringify({
          type: 'text',
          text: 'बहुत बढ़िया, बिना रुके अगले चरण को writeBoardStep से लिखते हुए आगे पढ़ाना जारी रखें जब तक अंतिम उत्तर न आ जाए।',
        })
      );
    }, 320);
  };

  const enableHandsFreeMic = async () => {
    if (isMutedRef.current) return;
    const attached = await attachLiveMicListener((base64) => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'audio', data: base64 }));
      }
    });
    setIsMicAttached(attached);
  };

  const closeLiveSession = () => {
    clearContinueTimer();
    clearScheduledBoardTimers();
    preparedLessonIdRef.current = null;
    pendingStartLessonRef.current = null;
    detachLiveMicListener();
    setIsMicAttached(false);

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    if (fallbackAudioRef.current) {
      fallbackAudioRef.current.pause();
      fallbackAudioRef.current = null;
    }

    clearOutputAudioQueue();
    isSpeakingRef.current = false;
    turnCompletedRef.current = false;
    userSpokeThisTurnRef.current = false;
    setIsSpeaking(false);
    setIsLiveActive(false);
    setIsConnectingLive(false);
    setIsPaused(false);
    isPausedRef.current = false;
  };

  // Fallback TTS only if Live WebSocket fails
  const startFallbackTts = async () => {
    const items = lessonStepsToBoardItems(lesson);
    if (items.length > 0) {
      setLiveItems(items);
    }
    const text =
      lesson.steps.map((s) => s.teacherExplanation).join(' ') || lesson.detectedQuestion;
    try {
      setIsLiveActive(true);
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voiceGender: preferences.voiceGender }),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (!data.audioBase64) return;
      const audio = new Audio(`data:audio/wav;base64,${data.audioBase64}`);
      audio.playbackRate = preferences.voiceSpeed;
      fallbackAudioRef.current = audio;
      setIsSpeaking(true);
      audio.onended = () => setIsSpeaking(false);
      audio.onerror = () => setIsSpeaking(false);
      await audio.play().catch(() => setIsSpeaking(false));
    } catch {
      setIsSpeaking(false);
    }
  };

  const getCleanLessonQuestion = () =>
    lesson.detectedQuestion &&
    lesson.detectedQuestion !== 'सवाल पढ़ा जा रहा है...' &&
    lesson.detectedQuestion !== 'फ़ोटो से प्रश्न पढ़ा जा रहा है...'
      ? lesson.detectedQuestion
      : '';

  const startLiveClassroom = (options?: { genderOverride?: VoiceGender; prepareOnly?: boolean }) => {
    const genderOverride = options?.genderOverride;
    const prepareOnly = Boolean(options?.prepareOnly);

    closeLiveSession();
    unlockOutputAudio();
    setLiveItems([]);
    setActiveDiagram(undefined);
    setBoardKey((k) => k + 1);
    setIsConnectingLive(true);
    setIsPaused(false);
    isPausedRef.current = false;
    isLessonFinishedRef.current = false;
    turnCompletedRef.current = false;
    userSpokeThisTurnRef.current = false;
    autoContinueCountRef.current = 0;
    preparedLessonIdRef.current = prepareOnly ? lesson.id : null;
    pendingStartLessonRef.current = null;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/live`);
    wsRef.current = ws;

    const gender = genderOverride || preferences.voiceGender;
    const cleanQuestion = getCleanLessonQuestion();

    ws.onopen = () => {
      if (prepareOnly) {
        ws.send(
          JSON.stringify({
            type: 'prepare',
            voiceGender: gender,
            subject: lesson.subject,
            level: preferences.level,
            examMode: preferences.examMode,
          })
        );
        if (pendingStartLessonRef.current) {
          const pending = pendingStartLessonRef.current;
          pendingStartLessonRef.current = null;
          ws.send(
            JSON.stringify({
              type: 'start_lesson',
              question: pending.question,
              images: pending.images,
            })
          );
        }
      } else {
        ws.send(
          JSON.stringify({
            type: 'init',
            voiceGender: gender,
            question: cleanQuestion,
            subject: lesson.subject,
            level: preferences.level,
            examMode: preferences.examMode,
            images: lesson.liveImages,
          })
        );
      }
    };

    const applyBoardAction = (msg: {
      name?: string;
      args?: {
        heading?: string;
        lines?: Array<{
          text?: string;
          latex?: string;
          style?: 'normal' | 'formula' | 'result';
        }>;
        isFinalStep?: boolean;
        text?: string;
        latex?: string;
        style?: 'normal' | 'formula' | 'result';
        methodTitle?: string;
        kind?: BlackboardDiagram['kind'];
        title?: string;
        labels?: string[];
        values?: number[];
        equation?: string;
      };
    }) => {
      if (isPausedRef.current) return;

      if (msg.name === 'writeBoardStep' && msg.args) {
        const { heading, lines = [], isFinalStep } = msg.args;
        const stepItems: LiveBoardItem[] = lines
          .filter((l) => Boolean(l?.text || l?.latex))
          .map((line, idx) => ({
            id: `step-${++lineSeqRef.current}-${Date.now()}-${idx}`,
            heading: idx === 0 ? heading : undefined,
            text: line.text || '',
            latex: line.latex,
            style:
              line.style === 'result' || line.style === 'formula' || line.style === 'normal'
                ? line.style
                : 'normal',
          }));

        if (stepItems.length === 0 && heading) {
          stepItems.push({
            id: `step-${++lineSeqRef.current}-${Date.now()}`,
            heading,
            text: '',
          });
        }

        if (stepItems.length > 0) {
          setLiveItems((prev) => [...prev, ...stepItems]);
        }

        if (isFinalStep || lines.some((l) => l?.style === 'result')) {
          isLessonFinishedRef.current = true;
        }
      } else if (msg.name === 'writeBoardLine' && msg.args?.text) {
        const nextId = `live-${++lineSeqRef.current}-${Date.now()}`;
        const { heading, text, latex, style } = msg.args;
        setLiveItems((prev) => [
          ...prev,
          {
            id: nextId,
            heading,
            text,
            latex,
            style:
              style === 'result' || style === 'formula' || style === 'normal'
                ? style
                : 'normal',
          },
        ]);
        if (style === 'result') {
          isLessonFinishedRef.current = true;
        }
      } else if (msg.name === 'startNewMethodOnBoard' && msg.args?.methodTitle) {
        const nextId = `method-${++lineSeqRef.current}-${Date.now()}`;
        isLessonFinishedRef.current = false;
        turnCompletedRef.current = false;
        autoContinueCountRef.current = 0;
        setLiveItems((prev) => [
          ...prev,
          {
            id: nextId,
            heading: msg.args?.methodTitle || 'दूसरी विधि',
            text: '',
            isMethodDivider: true,
          },
        ]);
      } else if (msg.name === 'drawBoardDiagram' && msg.args?.kind) {
        setActiveDiagram({
          kind: msg.args.kind,
          title: msg.args.title,
          labels: msg.args.labels,
          values: msg.args.values,
          equation: msg.args.equation,
        });
      }
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as {
          type: string;
          data?: string;
          name?: string;
          args?: {
            heading?: string;
            lines?: Array<{
              text?: string;
              latex?: string;
              style?: 'normal' | 'formula' | 'result';
            }>;
            isFinalStep?: boolean;
            text?: string;
            latex?: string;
            style?: 'normal' | 'formula' | 'result';
            methodTitle?: string;
            kind?: BlackboardDiagram['kind'];
            title?: string;
            labels?: string[];
            values?: number[];
            equation?: string;
          };
        };

        if (msg.type === 'ready') {
          setIsConnectingLive(false);
          setIsLiveActive(true);
          void enableHandsFreeMic();
        } else if (msg.type === 'audio' && msg.data) {
          setIsConnectingLive(false);
          setIsLiveActive(true);
          turnCompletedRef.current = false;
          userSpokeThisTurnRef.current = false;
          clearContinueTimer();
          // Drop stale chunks while student clicked Stop/Pause until student speaks or resumes
          if (isPausedRef.current) return;

          playPcm24kChunk(
            msg.data,
            (playing) => {
              isSpeakingRef.current = playing;
              if (!isPausedRef.current) {
                setIsSpeaking(playing);
              }
              if (!playing) {
                scheduleAutoContinueIfNeeded();
              }
            },
            preferences.voiceSpeed
          );
        } else if (msg.type === 'turnComplete') {
          turnCompletedRef.current = true;
          scheduleAutoContinueIfNeeded();
        } else if (msg.type === 'interrupted') {
          clearContinueTimer();
          clearScheduledBoardTimers();
          clearOutputAudioQueue();
          isSpeakingRef.current = false;
          setIsSpeaking(false);
        } else if (msg.type === 'inputTranscript') {
          // Student spoke to Sir/Ma'am! Unpause automatically so teacher replies & writes live
          userSpokeThisTurnRef.current = true;
          turnCompletedRef.current = false;
          autoContinueCountRef.current = 0;
          clearContinueTimer();
          if (isPausedRef.current) {
            isPausedRef.current = false;
            setIsPaused(false);
          }
        } else if (msg.type === 'board_action') {
          userSpokeThisTurnRef.current = false;
          turnCompletedRef.current = false;
          clearContinueTimer();

          // Synchronize step writing with the exact point in the audio playback buffer!
          const delayMs = Math.max(0, getOutputAudioLeadMs() - 100);
          if (delayMs <= 30) {
            applyBoardAction(msg);
          } else {
            const timer = setTimeout(() => {
              scheduledBoardTimersRef.current.delete(timer);
              applyBoardAction(msg);
            }, delayMs);
            scheduledBoardTimersRef.current.add(timer);
          }
        } else if (msg.type === 'error') {
          setIsConnectingLive(false);
          closeLiveSession();
          void startFallbackTts();
        }
      } catch {
        // ignore parse errors
      }
    };

    ws.onerror = () => {
      setIsConnectingLive(false);
      closeLiveSession();
      void startFallbackTts();
    };

    ws.onclose = () => {
      clearContinueTimer();
      clearScheduledBoardTimers();
      detachLiveMicListener();
      setIsMicAttached(false);
      setIsConnectingLive(false);
      setIsLiveActive(false);
      isSpeakingRef.current = false;
      setIsSpeaking(false);
    };
  };

  // Cleanup only when switching lessons or leaving classroom
  useEffect(() => {
    return () => closeLiveSession();
  }, [lesson.id]);

  // Parallel pre-warm during OCR + instant launch once OCR completes
  useEffect(() => {
    if (autoStartSignal === 0) {
      closeLiveSession();
      setLiveItems(lessonStepsToBoardItems(lesson));
      setActiveDiagram(
        lesson.steps.find((s) => s.diagram && s.diagram.kind !== 'none')?.diagram
      );
      setBoardKey((k) => k + 1);
      return;
    }

    if (isOcrPending) {
      // Pre-connect Gemini Live IN PARALLEL with fast OCR so there is zero sequential wait!
      startLiveClassroom({ prepareOnly: true });
      return;
    }

    // OCR just completed (or no OCR needed): dispatch immediately if pre-warmed!
    if (
      preparedLessonIdRef.current === lesson.id &&
      wsRef.current &&
      (wsRef.current.readyState === WebSocket.OPEN ||
        wsRef.current.readyState === WebSocket.CONNECTING)
    ) {
      preparedLessonIdRef.current = null;
      const cleanQuestion = getCleanLessonQuestion();
      if (wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'start_lesson',
            question: cleanQuestion,
            images: lesson.liveImages,
          })
        );
      } else {
        pendingStartLessonRef.current = {
          question: cleanQuestion,
          images: lesson.liveImages,
        };
      }
      return;
    }

    startLiveClassroom();
  }, [lesson.id, autoStartSignal, isOcrPending]);

  // Stop / Pause freezes BOTH voice and chalk writing immediately while keeping mic open to talk
  const handleTogglePauseOrStart = () => {
    if (!isLiveActive && !isConnectingLive) {
      startLiveClassroom();
      return;
    }

    if (!isPaused) {
      clearContinueTimer();
      clearScheduledBoardTimers();
      isPausedRef.current = true;
      setIsPaused(true);
      clearOutputAudioQueue();
      isSpeakingRef.current = false;
      setIsSpeaking(false);
      if (fallbackAudioRef.current) {
        fallbackAudioRef.current.pause();
      }
    } else {
      unlockOutputAudio();
      isPausedRef.current = false;
      setIsPaused(false);
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'text',
            text: 'जी, अब कृपया यहीं से बिना रुके आगे बोलकर और ब्लैकबोर्ड पर लिखकर समझाना जारी रखिए।',
          })
        );
      } else if (fallbackAudioRef.current) {
        void fallbackAudioRef.current.play().catch(() => {});
      }
    }
  };

  const handleToggleMute = async () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    isMutedRef.current = nextMuted;
    if (nextMuted) {
      detachLiveMicListener();
      setIsMicAttached(false);
    } else if (isLiveActive || isConnectingLive) {
      await enableHandsFreeMic();
    } else {
      startLiveClassroom();
    }
  };

  const hasDiagram = Boolean(activeDiagram && activeDiagram.kind !== 'none');

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 w-screen h-[100dvh] bg-[#0B1410] p-1.5 sm:p-3 flex flex-col'
          : 'flex-1 w-full h-full min-h-[calc(100dvh-11.25rem)] md:min-h-[calc(100dvh-6.75rem)] flex flex-col'
      }
    >
      {/* FULL-SCREEN RESPONSIVE DIGITAL BLACKBOARD */}
      <div className="flex-1 relative rounded-2xl overflow-hidden border-[5px] sm:border-[6px] border-[#6B4423] dark:border-[#4E3118] shadow-2xl flex flex-col">
        <div className="chalkboard-surface flex-1 p-4 sm:p-6 lg:p-8 flex flex-col justify-between overflow-hidden">
          {/* Question Strip */}
          <div className="flex items-start justify-between gap-3 pb-3 mb-4 border-b border-white/15 shrink-0">
            <div className="font-chalk text-base sm:text-xl lg:text-2xl text-amber-100 leading-snug">
              <span className="text-amber-300 mr-2">प्रश्न:</span>
              <MathText text={lesson.detectedQuestion} />
            </div>

            <button
              onClick={() => setIsFullscreen((v) => !v)}
              className="p-2 rounded-lg text-white/75 hover:text-white hover:bg-white/10 transition-colors shrink-0"
              aria-label={isFullscreen ? 'सामान्य स्क्रीन' : 'फुल स्क्रीन'}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          </div>

          {/* Live Chalk Writing & Diagram Canvas */}
          <div className="flex-1 overflow-y-auto pr-1">
            <div
              className={`grid grid-cols-1 ${
                hasDiagram ? 'lg:grid-cols-12' : ''
              } gap-5 items-start`}
            >
              <div className={hasDiagram ? 'lg:col-span-7' : ''}>
                <ChalkHandBoard
                  boardKey={`${lesson.id}-${boardKey}`}
                  items={liveItems}
                  paused={isPaused}
                  isSpeaking={isSpeaking}
                  voiceGender={preferences.voiceGender}
                  voiceSpeed={preferences.voiceSpeed}
                  getAudioLeadMs={getOutputAudioLeadMs}
                />
              </div>

              {hasDiagram && (
                <div className="lg:col-span-5 flex items-center justify-center pt-2">
                  <BlackboardDiagramCanvas
                    diagram={activeDiagram}
                    replayKey={boardKey}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Minimal Bottom Control Bar (Stop/Talk/Voice/Fullscreen) */}
          <div className="mt-3 pt-2.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 text-xs font-chalk text-amber-200/80">
              {isSpeaking && !isPaused ? (
                <div className="flex items-center gap-0.5 h-5" aria-hidden="true">
                  {[0, 1, 2].map((bar) => (
                    <motion.span
                      key={bar}
                      animate={{ height: ['4px', '14px', '5px', '12px', '4px'] }}
                      transition={{ repeat: Infinity, duration: 0.6, delay: bar * 0.12 }}
                      className="w-1 rounded-full bg-amber-300"
                    />
                  ))}
                </div>
              ) : null}
              <span>
                {isOcrPending
                  ? 'सवाल पढ़ा जा रहा है...'
                  : isConnectingLive
                  ? preferences.voiceGender === 'male'
                    ? 'सर जुड़ रहे हैं...'
                    : 'मैम जुड़ रही हैं...'
                  : isPaused
                  ? 'रुका हुआ — बोलकर पूछें या जारी रखें'
                  : isLiveActive && isMicAttached && !isMuted
                  ? 'बोलकर कभी भी सवाल या दूसरी विधि पूछें'
                  : ''}
              </span>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                onClick={handleTogglePauseOrStart}
                className={`h-9 px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                  isLiveActive && !isPaused
                    ? 'bg-rose-500/90 hover:bg-rose-600 text-white'
                    : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                }`}
              >
                {isLiveActive && !isPaused ? (
                  <>
                    <Pause className="w-3.5 h-3.5" />
                    <span>रोकें</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" />
                    <span>{isPaused ? 'जारी रखें' : 'शुरू करें'}</span>
                  </>
                )}
              </button>

              <button
                onClick={handleToggleMute}
                className={`h-9 w-9 rounded-xl flex items-center justify-center transition-colors ${
                  isMicAttached && !isMuted
                    ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/50'
                    : 'bg-white/10 text-white/75 hover:bg-white/15'
                }`}
                aria-label={isMuted ? 'माइक चालू करें' : 'माइक म्यूट करें'}
              >
                {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>

              <button
                onClick={() => startLiveClassroom()}
                className="h-9 w-9 rounded-xl bg-white/10 hover:bg-white/15 text-white flex items-center justify-center"
                aria-label="रीप्ले"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>

              <div className="flex items-center p-0.5 rounded-xl bg-white/10">
                {(['female', 'male'] as VoiceGender[]).map((g) => (
                  <button
                    key={g}
                    onClick={() => {
                      onUpdatePreferences({ voiceGender: g });
                      if (isLiveActive || isConnectingLive) {
                        startLiveClassroom({ genderOverride: g });
                      }
                    }}
                    className={`px-2 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                      preferences.voiceGender === g
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-white/75 hover:text-white'
                    }`}
                  >
                    {g === 'female' ? 'Ma’am' : 'Sir'}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

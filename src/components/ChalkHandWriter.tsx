import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { LiveBoardItem, VoiceGender } from '../types';
import { MathBlock, MathText } from './MathText';

interface ChalkHandBoardProps {
  items: LiveBoardItem[];
  paused: boolean;
  isSpeaking: boolean;
  voiceGender?: VoiceGender;
  voiceSpeed?: number;
  getAudioLeadMs?: () => number;
  boardKey: string;
}

function formatReadableMathPrefix(raw: string): string {
  return raw
    .replace(/\$/g, '')
    .replace(/\\times/g, '×')
    .replace(/\\div/g, '÷')
    .replace(/\\pm/g, '±')
    .replace(/\\approx/g, '≈')
    .replace(/\\neq/g, '≠')
    .replace(/\\leq/g, '≤')
    .replace(/\\geq/g, '≥')
    .replace(/\\pi/g, 'π')
    .replace(/\\theta/g, 'θ')
    .replace(/\\sqrt\{([^}]*)\}/g, '√($1)')
    .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '($1)/($2)')
    .replace(/\\/g, '');
}

function toGraphemes(text: string): string[] {
  if (!text) return [];
  try {
    const SegmenterCtor = (
      Intl as unknown as {
        Segmenter?: new (
          locale: string,
          opts: { granularity: string }
        ) => { segment: (s: string) => Iterable<{ segment: string }> };
      }
    ).Segmenter;
    if (SegmenterCtor) {
      const seg = new SegmenterCtor('hi', { granularity: 'grapheme' });
      return Array.from(seg.segment(text), (s) => s.segment);
    }
  } catch {
    // fallback below
  }
  return Array.from(text);
}

/**
 * Audio-clock-synchronized chalk cadence: dynamically scales writing speed to match
 * the remaining spoken audio duration so Ma'am/Sir's hand and voice finish together.
 */
function getSyncedGraphemeDelay(
  grapheme: string,
  idx: number,
  isSpeaking: boolean,
  leadMs: number,
  remainingUnits: number,
  voiceSpeed: number
): number {
  let baseUnitMs: number;
  if (isSpeaking && leadMs > 280 && remainingUnits > 0) {
    const targetFinishMs = Math.max(400, leadMs * 0.9);
    baseUnitMs = Math.max(30, Math.min(130, targetFinishMs / remainingUnits));
  } else {
    baseUnitMs = (isSpeaking ? 68 : 42) / Math.max(0.75, Math.min(1.5, voiceSpeed));
  }

  const jitter = ((idx * 19 + 7) % 12) - 5;
  let weight = 0.94;
  if (grapheme === ' ') weight = 1.25;
  else if ('=,+-×÷:।.?()'.includes(grapheme)) weight = 1.45;
  else if (grapheme.length >= 3) weight = 1.12;
  else if (grapheme.length === 2) weight = 1.02;

  return Math.max(22, Math.round(baseUnitMs * weight + jitter));
}

interface DustParticle {
  id: number;
  x: number;
  y: number;
}

const ChalkAnimatedTextPreview: React.FC<{ graphemes: string[]; count: number }> = ({
  graphemes,
  count,
}) => {
  if (count <= 0) return null;
  const clamped = Math.min(count, graphemes.length);
  const tailStart = Math.max(0, clamped - 3);
  const settled = graphemes.slice(0, tailStart).join('');
  const tail = graphemes.slice(tailStart, clamped);

  return (
    <>
      <span>{settled}</span>
      {tail.map((g, i) => {
        const isLast = i === tail.length - 1;
        const opacity = isLast ? 0.85 : i === tail.length - 2 ? 0.94 : 1;
        return g === ' ' ? (
          <span key={`sp-${tailStart + i}`}> </span>
        ) : (
          <span
            key={`g-${tailStart + i}`}
            style={{ opacity }}
            className={isLast ? 'chalk-stroke-char' : undefined}
          >
            {g}
          </span>
        );
      })}
    </>
  );
};

const HandChalkUnderline: React.FC<{ color?: string }> = ({ color = '#FDE047' }) => (
  <svg
    viewBox="0 0 220 10"
    preserveAspectRatio="none"
    className="w-40 sm:w-52 h-2 mt-0.5 opacity-85"
    aria-hidden="true"
  >
    <path
      d="M 2 6 Q 60 2, 115 5 T 218 4"
      fill="none"
      stroke={color}
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeDasharray="240"
      className="animate-[dash_280ms_ease-out_forwards]"
    />
  </svg>
);

export const ChalkHandBoard: React.FC<ChalkHandBoardProps> = ({
  items,
  paused,
  isSpeaking,
  voiceGender = 'female',
  voiceSpeed = 1,
  getAudioLeadMs,
  boardKey,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeAnchorRef = useRef<HTMLDivElement | null>(null);
  const caretRef = useRef<HTMLSpanElement | null>(null);
  const mathBoxRef = useRef<HTMLDivElement | null>(null);
  const handWrapperRef = useRef<HTMLDivElement | null>(null);

  const [writtenCount, setWrittenCount] = useState(0);
  const [phase, setPhase] = useState<'heading' | 'text' | 'latex'>('heading');
  const [typedCount, setTypedCount] = useState(0);
  const [mathRevealPct, setMathRevealPct] = useState(0);

  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const handTargetRef = useRef({
    x: 24,
    y: 28,
    visible: false,
    writing: false,
    pausing: false,
  });
  const handCurrentRef = useRef({
    x: 24,
    y: 28,
  });

  const [dustParticles, setDustParticles] = useState<DustParticle[]>([]);
  const dustIdRef = useRef(0);

  // Reset board only when lesson/replay changes
  useEffect(() => {
    setWrittenCount(0);
    setPhase('heading');
    setTypedCount(0);
    setMathRevealPct(0);
    setDustParticles([]);
    handTargetRef.current = { x: 24, y: 28, visible: false, writing: false, pausing: false };
    handCurrentRef.current = { x: 24, y: 28 };
  }, [boardKey]);

  const activeItem = items[writtenCount];

  // When a new active item enters, choose starting phase cleanly
  useEffect(() => {
    if (!activeItem) return;
    if (activeItem.heading) {
      setPhase('heading');
    } else if (activeItem.text) {
      setPhase('text');
    } else if (activeItem.latex) {
      setPhase('latex');
    }
    setTypedCount(0);
    setMathRevealPct(0);
  }, [writtenCount, activeItem?.id]);

  // Smooth scroll to active line as Ma'am writes down the blackboard
  useEffect(() => {
    if (activeItem) {
      activeAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [writtenCount, activeItem?.id, phase]);

  const activeHeadingGraphemes = useMemo(
    () => toGraphemes(activeItem?.heading ? formatReadableMathPrefix(activeItem.heading) : ''),
    [activeItem?.heading]
  );

  const activeTextGraphemes = useMemo(
    () => toGraphemes(activeItem?.text ? formatReadableMathPrefix(activeItem.text) : ''),
    [activeItem?.text]
  );

  const spawnDust = (x: number, y: number) => {
    const id = ++dustIdRef.current;
    setDustParticles((prev) => [
      ...prev.slice(-6),
      {
        id,
        x: x + (Math.random() - 0.5) * 7,
        y: y + (Math.random() - 0.5) * 4,
      },
    ]);
  };

  // Continuous 60fps hand kinematics (freezes immediately when paused)
  useEffect(() => {
    let rafId = 0;
    const tick = (now: number) => {
      const el = handWrapperRef.current;
      const target = handTargetRef.current;
      const cur = handCurrentRef.current;

      if (el) {
        if (!target.visible) {
          el.style.opacity = '0';
        } else {
          el.style.opacity = '1';
          if (!pausedRef.current) {
            const dx = target.x - cur.x;
            const dy = target.y - cur.y;
            const dist = Math.hypot(dx, dy);
            const lerpRate = dist > 36 ? 0.18 : 0.3;
            cur.x += dx * lerpRate;
            cur.y += dy * lerpRate;

            const liftFactor = Math.min(1, Math.max(0, (dist - 18) / 90));
            const liftY = -liftFactor * 13;
            const liftScale = 1 + liftFactor * 0.04;

            const t = now * 0.001;
            const strokeAmp =
              target.writing && !target.pausing && liftFactor < 0.25 ? 1 : 0.1;
            const strokeX = Math.cos(t * 16.5) * 2.6 * strokeAmp;
            const strokeY = (Math.sin(t * 23.0) * 3.8 + Math.sin(t * 10.0) * 1.4) * strokeAmp;
            const wristTilt = Math.sin(t * 11.5) * 3.2 * strokeAmp - liftFactor * 7.5;

            el.style.transform = `translate3d(${(cur.x + strokeX).toFixed(1)}px, ${(
              cur.y +
              strokeY +
              liftY
            ).toFixed(1)}px, 0) rotate(${wristTilt.toFixed(1)}deg) scale(${liftScale.toFixed(3)})`;
          }
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Update hand coordinates to follow active caret/equation
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || !activeItem) {
      handTargetRef.current.visible = false;
      return;
    }
    const cRect = container.getBoundingClientRect();

    if (phase === 'latex' && mathBoxRef.current) {
      const bRect = mathBoxRef.current.getBoundingClientRect();
      const x = Math.max(12, bRect.left - cRect.left + (bRect.width * mathRevealPct) / 100);
      const y = Math.max(12, bRect.top - cRect.top + bRect.height * 0.62);
      handTargetRef.current = { x, y, visible: true, writing: !paused, pausing: paused };
      if (!paused && Math.round(mathRevealPct) % 15 === 0) spawnDust(x, y);
      return;
    }

    const caret = caretRef.current;
    if (caret) {
      const kRect = caret.getBoundingClientRect();
      if (kRect.left !== 0 || kRect.top !== 0) {
        const x = Math.max(8, kRect.left - cRect.left);
        const y = Math.max(8, kRect.top - cRect.top + kRect.height * 0.74);
        const list = phase === 'heading' ? activeHeadingGraphemes : activeTextGraphemes;
        const prevCh = list[Math.max(0, typedCount - 1)] || '';
        handTargetRef.current = {
          x,
          y,
          visible: true,
          writing: !paused,
          pausing: paused || prevCh === ' ' || '=,+-×÷:।.?'.includes(prevCh),
        };
        if (!paused && typedCount > 0 && typedCount % 5 === 0) spawnDust(x, y);
      }
    }
  }, [
    activeItem,
    phase,
    typedCount,
    mathRevealPct,
    paused,
    activeHeadingGraphemes,
    activeTextGraphemes,
  ]);

  // Audio-clock-synchronized writing ticker (halts immediately when paused === true)
  useEffect(() => {
    if (paused || !activeItem) return;

    const estimateRemainingUnits = (): number => {
      let units = 0;
      if (phase === 'heading') {
        units += Math.max(0, activeHeadingGraphemes.length - typedCount);
        units += activeTextGraphemes.length;
        if (activeItem.latex) units += 14;
      } else if (phase === 'text') {
        units += Math.max(0, activeTextGraphemes.length - typedCount);
        if (activeItem.latex) units += 14;
      } else if (phase === 'latex') {
        units += Math.max(1, Math.round(((100 - mathRevealPct) / 100) * 14));
      }

      for (let i = writtenCount + 1; i < items.length; i++) {
        const it = items[i];
        if (it.heading) units += toGraphemes(it.heading).length;
        if (it.text) units += toGraphemes(it.text).length;
        if (it.latex) units += 14;
      }
      return Math.max(1, units);
    };

    const leadMs = getAudioLeadMs ? getAudioLeadMs() : 0;
    const remainingUnits = estimateRemainingUnits();

    if (phase === 'heading') {
      if (typedCount < activeHeadingGraphemes.length) {
        const ch = activeHeadingGraphemes[typedCount] || '';
        const delay = getSyncedGraphemeDelay(
          ch,
          typedCount,
          isSpeaking,
          leadMs,
          remainingUnits,
          voiceSpeed
        );
        const t = setTimeout(() => setTypedCount((c) => c + 1), delay);
        return () => clearTimeout(t);
      }
      const nextT = setTimeout(() => {
        if (activeItem.isMethodDivider || (!activeItem.text && !activeItem.latex)) {
          setWrittenCount((w) => w + 1);
        } else if (activeItem.text) {
          setPhase('text');
          setTypedCount(0);
        } else if (activeItem.latex) {
          setPhase('latex');
          setMathRevealPct(0);
        } else {
          setWrittenCount((w) => w + 1);
        }
      }, 120);
      return () => clearTimeout(nextT);
    }

    if (phase === 'text') {
      if (typedCount < activeTextGraphemes.length) {
        const ch = activeTextGraphemes[typedCount] || '';
        const delay = getSyncedGraphemeDelay(
          ch,
          typedCount,
          isSpeaking,
          leadMs,
          remainingUnits,
          voiceSpeed
        );
        const t = setTimeout(() => setTypedCount((c) => c + 1), delay);
        return () => clearTimeout(t);
      }
      const nextT = setTimeout(() => {
        if (activeItem.latex) {
          setPhase('latex');
          setMathRevealPct(0);
        } else {
          setWrittenCount((w) => w + 1);
        }
      }, 100);
      return () => clearTimeout(nextT);
    }

    if (phase === 'latex') {
      const latexLen = (activeItem.latex || '').length;
      if (mathRevealPct < 100) {
        const baseLatexMs =
          isSpeaking && leadMs > 280
            ? Math.min(2200, Math.max(700, (leadMs * 0.85 * 14) / remainingUnits))
            : Math.min(1500, Math.max(650, latexLen * 28));
        const tickMs = 34;
        const delta = (100 / baseLatexMs) * tickMs;
        const t = setTimeout(() => {
          setMathRevealPct((p) => Math.min(100, p + delta));
        }, tickMs);
        return () => clearTimeout(t);
      }
      const nextT = setTimeout(() => {
        setWrittenCount((w) => w + 1);
      }, 110);
      return () => clearTimeout(nextT);
    }
  }, [
    paused,
    activeItem,
    phase,
    typedCount,
    mathRevealPct,
    isSpeaking,
    voiceSpeed,
    getAudioLeadMs,
    items,
    writtenCount,
    activeHeadingGraphemes,
    activeTextGraphemes,
  ]);

  const getMaskStyle = (pct: number): React.CSSProperties => {
    if (pct >= 99.5) return {};
    const solid = Math.max(0, pct - 3.5).toFixed(1);
    const fade = Math.min(100, pct + 2.5).toFixed(1);
    const mask = `linear-gradient(90deg, #000 0%, #000 ${solid}%, transparent ${fade}%)`;
    return { WebkitMaskImage: mask, maskImage: mask };
  };

  const completedItems = items.slice(0, writtenCount);

  return (
    <div ref={containerRef} className="relative min-h-[280px] select-none space-y-3">
      {/* Empty board whisper right before Ma'am starts writing the first line */}
      {items.length === 0 && (
        <div className="py-10 font-chalk text-lg sm:text-xl text-amber-200/80">
          {voiceGender === 'female'
            ? 'प्रिया मैम सवाल देखकर अभी बोर्ड पर लिखना शुरू कर रही हैं...'
            : 'आर्यन सर सवाल देखकर अभी बोर्ड पर लिखना शुरू कर रहे हैं...'}
        </div>
      )}

      {/* COMPLETED LIVE LINES ALREADY WRITTEN ON BLACKBOARD */}
      {completedItems.map((item, idx) =>
        item.isMethodDivider ? (
          <div
            key={item.id}
            className="mt-5 pt-4 border-t-2 border-dashed border-amber-300/50"
          >
            <div className="font-chalk text-xl sm:text-2xl text-amber-300 chalk-text-glow">
              {item.heading}
            </div>
            <HandChalkUnderline color="#FDE047" />
          </div>
        ) : (
          <div key={item.id} className="space-y-1">
            {item.heading && (
              <div className="pt-2.5">
                <div className="font-chalk text-xl sm:text-2xl text-amber-300 chalk-text-glow">
                  {item.heading}
                </div>
                <HandChalkUnderline />
              </div>
            )}

            <div
              style={{ transform: `rotate(${idx % 2 === 0 ? '-0.2deg' : '0.18deg'})` }}
              className={`pl-1 origin-left ${
                item.style === 'result'
                  ? 'mt-3 p-3 rounded-xl border-2 border-dashed border-emerald-400/65 bg-emerald-950/20 inline-block max-w-full'
                  : ''
              }`}
            >
              {item.text && (
                <div
                  className={`font-chalk text-lg sm:text-xl lg:text-[22px] leading-relaxed chalk-text-glow ${
                    item.style === 'result'
                      ? 'text-emerald-300 font-bold'
                      : item.style === 'formula'
                      ? 'text-sky-200'
                      : 'text-slate-100'
                  }`}
                >
                  <MathText text={item.text} />
                </div>
              )}

              {item.latex && (
                <div
                  className={`mt-1 pl-3 inline-block max-w-full overflow-x-auto ${
                    item.style === 'result'
                      ? 'chalk-highlight'
                      : item.style === 'formula'
                      ? 'chalk-cyan px-3 py-1 rounded-lg border border-sky-300/35'
                      : ''
                  }`}
                >
                  <MathBlock latex={item.latex} />
                </div>
              )}
            </div>
          </div>
        )
      )}

      {/* CURRENTLY-BEING-WRITTEN LINE BY MA'AM'S HAND */}
      {activeItem && (
        <div ref={activeAnchorRef} className="space-y-1.5">
          {activeItem.isMethodDivider ? (
            <div className="mt-5 pt-4 border-t-2 border-dashed border-amber-300/50">
              <div className="font-chalk text-xl sm:text-2xl text-amber-300 chalk-text-glow">
                <ChalkAnimatedTextPreview
                  graphemes={activeHeadingGraphemes}
                  count={typedCount}
                />
                <span ref={caretRef} className="inline-block w-0.5 h-6 align-middle" />
              </div>
            </div>
          ) : (
            <>
              {activeItem.heading && (
                <div className="pt-2.5">
                  <div className="font-chalk text-xl sm:text-2xl text-amber-300 chalk-text-glow">
                    {phase === 'heading' ? (
                      <>
                        <ChalkAnimatedTextPreview
                          graphemes={activeHeadingGraphemes}
                          count={typedCount}
                        />
                        <span ref={caretRef} className="inline-block w-0.5 h-6 align-middle" />
                      </>
                    ) : (
                      <span>{activeItem.heading}</span>
                    )}
                  </div>
                  {phase !== 'heading' && <HandChalkUnderline />}
                </div>
              )}

              {phase !== 'heading' && (
                <div
                  className={`pl-1 ${
                    activeItem.style === 'result'
                      ? 'mt-3 p-3 rounded-xl border-2 border-dashed border-emerald-400/65 bg-emerald-950/20 inline-block max-w-full'
                      : ''
                  }`}
                >
                  {activeItem.text && (
                    <div
                      className={`font-chalk text-lg sm:text-xl lg:text-[22px] leading-relaxed chalk-text-glow ${
                        activeItem.style === 'result'
                          ? 'text-emerald-300 font-bold'
                          : activeItem.style === 'formula'
                          ? 'text-sky-200'
                          : 'text-slate-100'
                      }`}
                    >
                      {phase === 'text' ? (
                        <>
                          <ChalkAnimatedTextPreview
                            graphemes={activeTextGraphemes}
                            count={typedCount}
                          />
                          <span ref={caretRef} className="inline-block w-0.5 h-5 align-middle" />
                        </>
                      ) : (
                        <MathText text={activeItem.text} />
                      )}
                    </div>
                  )}

                  {activeItem.latex && phase === 'latex' && (
                    <div
                      ref={mathBoxRef}
                      style={getMaskStyle(mathRevealPct)}
                      className={`mt-1 pl-3 inline-block max-w-full overflow-x-auto ${
                        activeItem.style === 'result'
                          ? 'chalk-highlight'
                          : activeItem.style === 'formula'
                          ? 'chalk-cyan px-3 py-1 rounded-lg border border-sky-300/35'
                          : ''
                      }`}
                    >
                      <MathBlock latex={activeItem.latex} />
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Subtle Chalk Dust Trail */}
      {dustParticles.map((p) => (
        <span
          key={p.id}
          aria-hidden="true"
          style={{ left: `${p.x}px`, top: `${p.y}px` }}
          className="pointer-events-none absolute w-1 h-1 rounded-full bg-amber-100/50 chalk-dust-mote"
        />
      ))}

      {/* REALISTIC 60FPS HUMAN HAND HOLDING CHALK STICK */}
      <div
        ref={handWrapperRef}
        aria-hidden="true"
        style={{
          opacity: 0,
          transformOrigin: '2px 2px',
          willChange: 'transform, opacity',
        }}
        className="pointer-events-none absolute top-0 left-0 z-20 transition-opacity duration-200"
      >
        <span className="block -ml-1 -mt-1 w-2 h-2 rounded-full bg-amber-100/90 shadow-[0_0_8px_rgba(254,243,199,0.85)]" />

        <svg
          width="84"
          height="84"
          viewBox="0 0 96 96"
          className="-mt-2 -ml-0.5 drop-shadow-[0_10px_14px_rgba(0,0,0,0.55)]"
        >
          <defs>
            <linearGradient id="chalkBody" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFFBEB" />
              <stop offset="100%" stopColor="#FDE68A" />
            </linearGradient>
            <linearGradient id="skinLight" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#F2C6A5" />
              <stop offset="60%" stopColor="#DFA57E" />
              <stop offset="100%" stopColor="#C98A63" />
            </linearGradient>
            <linearGradient id="skinShadow" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#D69870" />
              <stop offset="100%" stopColor="#B67650" />
            </linearGradient>
          </defs>

          <polygon
            points="1,1 7,3 31,26 24,33 2,8"
            fill="url(#chalkBody)"
            stroke="#EAB308"
            strokeWidth="0.9"
          />
          <circle cx="3" cy="3" r="1.6" fill="#FFFFFF" />

          <path
            d="M27 32 C34 29, 43 32, 48 39 L63 57 C66 62, 60 73, 49 75 C39 76, 30 68, 25 57 L20 44 C18 38, 21 34, 27 32 Z"
            fill="url(#skinShadow)"
            stroke="#A36643"
            strokeWidth="1.2"
          />
          <path
            d="M21 28 C29 25, 42 29, 48 37 C51 41, 46 46, 40 44 L23 36 C19 34, 18 30, 21 28 Z"
            fill="url(#skinLight)"
            stroke="#B67650"
            strokeWidth="1.1"
          />
          <path
            d="M15 16 C22 13, 35 19, 45 29 C50 34, 48 40, 41 39 L21 27 C14 23, 12 18, 15 16 Z"
            fill="url(#skinLight)"
            stroke="#B67650"
            strokeWidth="1.2"
          />
          <ellipse
            cx="18.5"
            cy="19"
            rx="2.6"
            ry="1.6"
            transform="rotate(28 18.5 19)"
            fill="#FBE4D2"
            opacity="0.7"
          />
          <path
            d="M12 24 C17 20, 28 24, 33 32 C36 37, 30 42, 23 39 L13 31 C10 29, 10 26, 12 24 Z"
            fill="url(#skinLight)"
            stroke="#B67650"
            strokeWidth="1.2"
          />
          <path d="M49 59 L78 88 L94 74 L63 45 Z" fill="url(#skinLight)" />
          {voiceGender === 'female' ? (
            <>
              <path
                d="M58 67 Q71 58 76 53"
                fill="none"
                stroke="#F59E0B"
                strokeWidth="2.6"
                strokeLinecap="round"
              />
              <path
                d="M62 71 Q75 62 80 57"
                fill="none"
                stroke="#D97706"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <path d="M67 76 L88 95 L96 87 L80 61 Z" fill="#047857" />
            </>
          ) : (
            <path d="M64 73 L88 96 L96 88 L77 58 Z" fill="#1E3A8A" />
          )}
        </svg>
      </div>
    </div>
  );
};

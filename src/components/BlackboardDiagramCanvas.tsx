import React from 'react';
import { motion } from 'motion/react';
import type { BlackboardDiagram } from '../types';

interface Props {
  diagram?: BlackboardDiagram;
  replayKey: number;
}

function safeEvalMath(expr: string, x: number): number | null {
  try {
    const sanitized = expr
      .replace(/\^/g, '**')
      .replace(/sin/g, 'Math.sin')
      .replace(/cos/g, 'Math.cos')
      .replace(/tan/g, 'Math.tan')
      .replace(/sqrt/g, 'Math.sqrt')
      .replace(/abs/g, 'Math.abs')
      .replace(/pi/gi, 'Math.PI');
    if (/[^0-9x+\-*/()., MathPIsincotaqrtbs]/.test(sanitized)) return null;
    const fn = new Function('x', `return (${sanitized});`);
    const y = fn(x);
    return typeof y === 'number' && Number.isFinite(y) ? y : null;
  } catch {
    return null;
  }
}

export const BlackboardDiagramCanvas: React.FC<Props> = ({ diagram, replayKey }) => {
  if (!diagram || diagram.kind === 'none') return null;

  const labels = diagram.labels || [];
  const values = diagram.values || [];

  return (
    <div className="p-2 text-white">
      {diagram.title && (
        <div className="text-sm font-chalk tracking-wide text-amber-200/90 mb-2 text-center">
          {diagram.title}
        </div>
      )}

      {diagram.kind === 'triangle' && (
        <svg key={`tri-${replayKey}`} viewBox="0 0 280 185" className="w-full max-w-[280px] mx-auto overflow-visible">
          {/* Right Triangle */}
          <motion.polygon
            points="55,30 55,145 225,145"
            fill="rgba(253, 224, 71, 0.06)"
            stroke="#F8FAFC"
            strokeWidth="2.4"
            strokeLinejoin="round"
            initial={{ pathLength: 0, opacity: 0.4 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.7, ease: 'easeOut' }}
          />
          {/* Right angle square */}
          <polyline points="55,127 73,127 73,145" fill="none" stroke="#7DD3FC" strokeWidth="1.8" />
          {/* Vertices */}
          <text x="42" y="25" fill="#FDE047" fontSize="13" fontFamily="Kalam, cursive">{labels[0] || 'A'}</text>
          <text x="38" y="156" fill="#FDE047" fontSize="13" fontFamily="Kalam, cursive">{labels[1] || 'B'}</text>
          <text x="232" y="156" fill="#FDE047" fontSize="13" fontFamily="Kalam, cursive">{labels[2] || 'C'}</text>
          {/* Side Labels */}
          <text x="140" y="166" textAnchor="middle" fill="#7DD3FC" fontSize="13" fontFamily="Kalam, cursive">
            {labels[3] || (values[0] ? `आधार = ${values[0]}` : 'आधार')}
          </text>
          <text x="32" y="92" textAnchor="middle" fill="#7DD3FC" fontSize="13" fontFamily="Kalam, cursive" transform="rotate(-90 32 92)">
            {labels[4] || (values[1] ? `लंब = ${values[1]}` : 'लंब')}
          </text>
          <text x="155" y="76" textAnchor="middle" fill="#FDE047" fontSize="13" fontFamily="Kalam, cursive" transform="rotate(33 155 76)">
            {labels[5] || 'कर्ण'}
          </text>
        </svg>
      )}

      {diagram.kind === 'circle' && (
        <svg key={`cir-${replayKey}`} viewBox="0 0 240 180" className="w-full max-w-[240px] mx-auto">
          <motion.circle
            cx="120"
            cy="90"
            r="64"
            fill="rgba(125, 211, 252, 0.07)"
            stroke="#F8FAFC"
            strokeWidth="2.4"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.7 }}
          />
          <circle cx="120" cy="90" r="3" fill="#FDE047" />
          <motion.line
            x1="120"
            y1="90"
            x2="184"
            y2="90"
            stroke="#FDE047"
            strokeWidth="2"
            strokeDasharray="4 3"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.4, delay: 0.3 }}
          />
          <text x="112" y="82" fill="#FDE047" fontSize="12" fontFamily="Kalam, cursive">{labels[0] || 'O'}</text>
          <text x="150" y="82" textAnchor="middle" fill="#7DD3FC" fontSize="12" fontFamily="Kalam, cursive">
            {labels[1] || (values[0] ? `r = ${values[0]}` : 'त्रिज्या r')}
          </text>
        </svg>
      )}

      {diagram.kind === 'rectangle' && (
        <svg key={`rect-${replayKey}`} viewBox="0 0 260 165" className="w-full max-w-[260px] mx-auto">
          <motion.rect
            x="45"
            y="32"
            width="170"
            height="95"
            fill="rgba(253, 224, 71, 0.06)"
            stroke="#F8FAFC"
            strokeWidth="2.4"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.6 }}
          />
          <text x="130" y="148" textAnchor="middle" fill="#7DD3FC" fontSize="13" fontFamily="Kalam, cursive">
            {labels[0] || (values[0] ? `लंबाई = ${values[0]}` : 'लंबाई')}
          </text>
          <text x="228" y="82" textAnchor="start" fill="#FDE047" fontSize="13" fontFamily="Kalam, cursive">
            {labels[1] || (values[1] ? `चौड़ाई = ${values[1]}` : 'चौड़ाई')}
          </text>
        </svg>
      )}

      {diagram.kind === 'bar_comparison' && (
        <svg key={`bar-${replayKey}`} viewBox="0 0 280 165" className="w-full max-w-[280px] mx-auto">
          <line x1="30" y1="132" x2="260" y2="132" stroke="#94A3B8" strokeWidth="1.5" />
          <line x1="30" y1="22" x2="30" y2="132" stroke="#94A3B8" strokeWidth="1.5" />
          {(values.length ? values : [60, 85, 45]).slice(0, 5).map((val, i, arr) => {
            const maxVal = Math.max(...arr, 1);
            const barH = Math.max(12, (val / maxVal) * 92);
            const barW = Math.min(36, 170 / arr.length);
            const x = 48 + i * (barW + 18);
            const y = 132 - barH;
            return (
              <g key={i}>
                <motion.rect
                  x={x}
                  y={y}
                  width={barW}
                  height={barH}
                  rx="3"
                  fill={i % 2 === 0 ? 'rgba(253, 224, 71, 0.3)' : 'rgba(125, 211, 252, 0.3)'}
                  stroke={i % 2 === 0 ? '#FDE047' : '#7DD3FC'}
                  strokeWidth="1.8"
                  initial={{ scaleY: 0, originY: '132px' }}
                  animate={{ scaleY: 1 }}
                  transition={{ duration: 0.4, delay: i * 0.1 }}
                />
                <text x={x + barW / 2} y={y - 6} textAnchor="middle" fill="#F8FAFC" fontSize="11" fontFamily="IBM Plex Mono, monospace">
                  {val}
                </text>
                <text x={x + barW / 2} y="149" textAnchor="middle" fill="#CBD5E1" fontSize="10" fontFamily="Kalam, cursive">
                  {(labels[i] || `मान ${i + 1}`).slice(0, 8)}
                </text>
              </g>
            );
          })}
        </svg>
      )}

      {diagram.kind === 'number_line' && (
        <svg key={`nl-${replayKey}`} viewBox="0 0 280 110" className="w-full max-w-[280px] mx-auto">
          <motion.line
            x1="25"
            y1="56"
            x2="255"
            y2="56"
            stroke="#F8FAFC"
            strokeWidth="2.2"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.5 }}
          />
          <polygon points="255,51 265,56 255,61" fill="#F8FAFC" />
          <polygon points="25,51 15,56 25,61" fill="#F8FAFC" />
          {[0, 1, 2, 3, 4].map((step) => {
            const x = 45 + step * 48;
            const minV = values[0] ?? 0;
            const maxV = values[2] ?? 100;
            const tickVal = Math.round(minV + ((maxV - minV) * step) / 4);
            const isTarget = step === 2;
            return (
              <g key={step}>
                <line x1={x} y1="48" x2={x} y2="64" stroke={isTarget ? '#FDE047' : '#94A3B8'} strokeWidth={isTarget ? '2.5' : '1.5'} />
                <text x={x} y="84" textAnchor="middle" fill={isTarget ? '#FDE047' : '#E2E8F0'} fontSize="12" fontFamily="IBM Plex Mono, monospace">
                  {isTarget && values[1] !== undefined ? values[1] : tickVal}
                </text>
              </g>
            );
          })}
          {labels[1] && (
            <text x="141" y="34" textAnchor="middle" fill="#7DD3FC" fontSize="12" fontFamily="Kalam, cursive">
              {labels[1]}
            </text>
          )}
        </svg>
      )}

      {diagram.kind === 'speed_distance' && (
        <svg key={`sd-${replayKey}`} viewBox="0 0 280 120" className="w-full max-w-[280px] mx-auto">
          <circle cx="40" cy="68" r="6" fill="#FDE047" />
          <circle cx="240" cy="68" r="6" fill="#7DD3FC" />
          <motion.line
            x1="48"
            y1="68"
            x2="230"
            y2="68"
            stroke="#F8FAFC"
            strokeWidth="2.2"
            strokeDasharray="6 4"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.7 }}
          />
          <polygon points="228,62 238,68 228,74" fill="#F8FAFC" />
          <text x="40" y="92" textAnchor="middle" fill="#FDE047" fontSize="11" fontFamily="Kalam, cursive">
            {labels[0] || 'प्रारंभ A'}
          </text>
          <text x="240" y="92" textAnchor="middle" fill="#7DD3FC" fontSize="11" fontFamily="Kalam, cursive">
            {labels[1] || 'गंतव्य B'}
          </text>
          <text x="140" y="42" textAnchor="middle" fill="#FDE047" fontSize="12" fontFamily="Kalam, cursive">
            {labels[2] || (values[0] ? `चाल: ${values[0]}` : 'चाल × समय')}
          </text>
          <text x="140" y="88" textAnchor="middle" fill="#CBD5E1" fontSize="11" fontFamily="Kalam, cursive">
            {labels[4] || (values[2] ? `दूरी = ${values[2]}` : 'दूरी')}
          </text>
        </svg>
      )}

      {diagram.kind === 'venn' && (
        <svg key={`venn-${replayKey}`} viewBox="0 0 260 160" className="w-full max-w-[260px] mx-auto">
          <motion.circle
            cx="100"
            cy="82"
            r="48"
            fill="rgba(253, 224, 71, 0.14)"
            stroke="#FDE047"
            strokeWidth="2"
            initial={{ scale: 0.7, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
          />
          <motion.circle
            cx="160"
            cy="82"
            r="48"
            fill="rgba(125, 211, 252, 0.14)"
            stroke="#7DD3FC"
            strokeWidth="2"
            initial={{ scale: 0.7, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: 0.15 }}
          />
          <text x="72" y="84" textAnchor="middle" fill="#FDE047" fontSize="12" fontFamily="Kalam, cursive">
            {labels[0] || 'A'}
          </text>
          <text x="130" y="84" textAnchor="middle" fill="#F8FAFC" fontSize="12" fontFamily="Kalam, cursive">
            {labels[2] || 'दोनों'}
          </text>
          <text x="188" y="84" textAnchor="middle" fill="#7DD3FC" fontSize="12" fontFamily="Kalam, cursive">
            {labels[1] || 'B'}
          </text>
        </svg>
      )}

      {diagram.kind === 'coordinate_graph' && (() => {
        const expr = diagram.equation || 'x*x - 2';
        const pts: string[] = [];
        for (let px = -5; px <= 5; px += 0.25) {
          const py = safeEvalMath(expr, px);
          if (py !== null && py >= -6 && py <= 6) {
            const sx = 140 + px * 22;
            const sy = 85 - py * 12;
            pts.push(`${sx.toFixed(1)},${sy.toFixed(1)}`);
          }
        }
        return (
          <svg key={`graph-${replayKey}`} viewBox="0 0 280 170" className="w-full max-w-[280px] mx-auto">
            <line x1="20" y1="85" x2="260" y2="85" stroke="#64748B" strokeWidth="1.3" />
            <line x1="140" y1="10" x2="140" y2="160" stroke="#64748B" strokeWidth="1.3" />
            <text x="252" y="78" fill="#94A3B8" fontSize="10">x</text>
            <text x="146" y="18" fill="#94A3B8" fontSize="10">y</text>
            {pts.length > 1 && (
              <motion.polyline
                points={pts.join(' ')}
                fill="none"
                stroke="#FDE047"
                strokeWidth="2.4"
                strokeLinecap="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.8 }}
              />
            )}
          </svg>
        );
      })()}
    </div>
  );
};

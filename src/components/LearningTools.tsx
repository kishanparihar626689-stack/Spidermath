import React, { useMemo, useState } from 'react';
import { BookOpen, Calculator, LineChart, Search, Sparkles } from 'lucide-react';
import { FORMULAS } from '../data/curriculum';
import { MathBlock } from './MathText';

interface LearningToolsProps {
  onAskTeacherQuestion: (q: string, subject: string) => void;
}

type ToolTab = 'formulas' | 'calculator' | 'graph';

function evalExpression(expr: string, xVal = 0): number | null {
  try {
    const clean = expr
      .replace(/×/g, '*')
      .replace(/÷/g, '/')
      .replace(/\^/g, '**')
      .replace(/π/g, 'Math.PI')
      .replace(/\bpi\b/gi, 'Math.PI')
      .replace(/\be\b/g, 'Math.E')
      .replace(/\bsin\(/g, 'Math.sin(')
      .replace(/\bcos\(/g, 'Math.cos(')
      .replace(/\btan\(/g, 'Math.tan(')
      .replace(/\blog\(/g, 'Math.log10(')
      .replace(/\bln\(/g, 'Math.log(')
      .replace(/\bsqrt\(/g, 'Math.sqrt(')
      .replace(/\babs\(/g, 'Math.abs(');
    const fn = new Function('x', `return (${clean});`);
    const res = fn(xVal);
    return typeof res === 'number' && Number.isFinite(res) ? res : null;
  } catch {
    return null;
  }
}

export const LearningTools: React.FC<LearningToolsProps> = ({ onAskTeacherQuestion }) => {
  const [activeTool, setActiveTool] = useState<ToolTab>('formulas');

  // Formula search
  const [formulaSearch, setFormulaSearch] = useState('');
  const filteredFormulas = useMemo(() => {
    const q = formulaSearch.trim().toLowerCase();
    if (!q) return FORMULAS;
    return FORMULAS.filter(
      (f) =>
        f.titleHi.toLowerCase().includes(q) ||
        f.titleEn.toLowerCase().includes(q) ||
        f.subject.toLowerCase().includes(q) ||
        f.meaningHi.toLowerCase().includes(q)
    );
  }, [formulaSearch]);

  // Scientific calculator state
  const [calcExpr, setCalcExpr] = useState('');
  const [calcResult, setCalcResult] = useState<string>('0');
  const [isDeg, setIsDeg] = useState(true);
  const [calcHistory, setCalcHistory] = useState<string[]>([]);

  const handleCalcEvaluate = () => {
    if (!calcExpr.trim()) return;
    let expr = calcExpr;
    if (isDeg) {
      expr = expr
        .replace(/sin\(([^)]+)\)/g, 'sin(($1)*Math.PI/180)')
        .replace(/cos\(([^)]+)\)/g, 'cos(($1)*Math.PI/180)')
        .replace(/tan\(([^)]+)\)/g, 'tan(($1)*Math.PI/180)');
    }
    const val = evalExpression(expr, 0);
    if (val === null) {
      setCalcResult('त्रुटि');
    } else {
      const formatted = Number.isInteger(val) ? String(val) : Number(val.toFixed(6)).toString();
      setCalcResult(formatted);
      setCalcHistory((prev) => [`${calcExpr} = ${formatted}`, ...prev].slice(0, 5));
    }
  };

  const calcButtons = [
    ['sin(', 'cos(', 'tan(', 'sqrt('],
    ['log(', 'ln(', '^', 'π'],
    ['(', ')', 'C', '⌫'],
    ['7', '8', '9', '÷'],
    ['4', '5', '6', '×'],
    ['1', '2', '3', '-'],
    ['0', '.', '=', '+'],
  ];

  // Graph plotter state
  const [fn1, setFn1] = useState('x^2 - 4');
  const [fn2, setFn2] = useState('2*x + 1');
  const [zoom, setZoom] = useState(8);

  const buildPlotPoints = (expr: string, range: number): string => {
    if (!expr.trim()) return '';
    const pts: string[] = [];
    const step = range / 60;
    for (let x = -range; x <= range; x += step) {
      const y = evalExpression(expr, x);
      if (y !== null && Math.abs(y) <= range * 1.4) {
        const sx = 180 + (x / range) * 160;
        const sy = 140 - (y / range) * 120;
        pts.push(`${sx.toFixed(1)},${sy.toFixed(1)}`);
      }
    }
    return pts.join(' ');
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            स्मार्ट अध्ययन उपकरण (Formula · Calculator · Graph)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            सूत्र पुस्तिका, वैज्ञानिक कैलकुलेटर और गणित ग्राफ़ प्लॉटर
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
          <button
            onClick={() => setActiveTool('formulas')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              activeTool === 'formulas'
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>सूत्र पुस्तिका</span>
          </button>
          <button
            onClick={() => setActiveTool('calculator')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              activeTool === 'calculator'
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Calculator className="w-3.5 h-3.5" />
            <span>कैलकुलेटर</span>
          </button>
          <button
            onClick={() => setActiveTool('graph')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              activeTool === 'graph'
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <LineChart className="w-3.5 h-3.5" />
            <span>ग्राफ़ प्लॉटर</span>
          </button>
        </div>
      </div>

      {/* FORMULA LIBRARY */}
      {activeTool === 'formulas' && (
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={formulaSearch}
              onChange={(e) => setFormulaSearch(e.target.value)}
              placeholder="सूत्र या विषय खोजें (जैसे: पाइथागोरस, प्रतिशत, Algebra)..."
              className="w-full min-h-[42px] pl-10 pr-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredFormulas.map((f) => (
              <div
                key={f.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 flex flex-col justify-between gap-2.5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>{f.subject}</span>
                    <span>{f.titleEn}</span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {f.titleHi}
                  </div>
                  <div className="my-2 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto text-slate-900 dark:text-amber-300">
                    <MathBlock latex={f.latex} />
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {f.meaningHi}
                  </p>
                  <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-1">
                    उदाहरण: {f.exampleHi}
                  </p>
                </div>

                <button
                  onClick={() =>
                    onAskTeacherQuestion(
                      `${f.titleHi} (${f.titleEn}) सूत्र को एक आसान उदाहरण सहित ब्लैकबोर्ड पर समझाइए।`,
                      f.subject
                    )
                  }
                  className="self-start text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline flex items-center gap-1"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>ब्लैकबोर्ड पर विस्तार से समझें</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SCIENTIFIC CALCULATOR */}
      {activeTool === 'calculator' && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          <div className="md:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <button
                onClick={() => setIsDeg((v) => !v)}
                className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 text-xs font-mono-tabular font-medium text-slate-800 dark:text-slate-200"
              >
                {isDeg ? 'DEG (अंश)' : 'RAD (रेडियन)'}
              </button>
              <span className="text-xs text-slate-500">वैज्ञानिक कैलकुलेटर</span>
            </div>

            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 text-right">
              <input
                type="text"
                value={calcExpr}
                onChange={(e) => setCalcExpr(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleCalcEvaluate()}
                placeholder="गणना लिखें जैसे sin(30) + 5^2"
                className="w-full text-right bg-transparent text-sm font-mono-tabular text-slate-600 dark:text-slate-300 focus:outline-none"
              />
              <div className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-white mt-1 truncate">
                {calcResult}
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {calcButtons.flat().map((btn) => (
                <button
                  key={btn}
                  onClick={() => {
                    if (btn === 'C') {
                      setCalcExpr('');
                      setCalcResult('0');
                    } else if (btn === '⌫') {
                      setCalcExpr((p) => p.slice(0, -1));
                    } else if (btn === '=') {
                      handleCalcEvaluate();
                    } else {
                      setCalcExpr((p) => p + btn);
                    }
                  }}
                  className={`min-h-[42px] rounded-xl text-sm font-mono-tabular font-medium transition-colors ${
                    btn === '='
                      ? 'bg-emerald-700 hover:bg-emerald-800 text-white font-semibold'
                      : btn === 'C'
                      ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                      : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {btn}
                </button>
              ))}
            </div>
          </div>

          <div className="md:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">हाल की गणनाएँ</div>
            {calcHistory.length === 0 ? (
              <p className="text-xs text-slate-500">कोई पिछली गणना नहीं। ऊपर मान दर्ज करें और = दबाएँ।</p>
            ) : (
              <div className="space-y-1.5">
                {calcHistory.map((item, idx) => (
                  <div
                    key={idx}
                    className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 text-xs font-mono-tabular text-slate-700 dark:text-slate-200"
                  >
                    {item}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MATHEMATICAL GRAPH PLOTTER */}
      {activeTool === 'graph' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          <div className="lg:col-span-5 space-y-3">
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                समीकरण 1: y = f(x) (पीली रेखा)
              </label>
              <input
                type="text"
                value={fn1}
                onChange={(e) => setFn1(e.target.value)}
                className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono-tabular text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                समीकरण 2: y = g(x) (नीली रेखा)
              </label>
              <input
                type="text"
                value={fn2}
                onChange={(e) => setFn2(e.target.value)}
                className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono-tabular text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400 flex justify-between">
                <span>ज़ूम रेंज (X/Y अक्ष)</span>
                <span className="font-mono-tabular">±{zoom}</span>
              </label>
              <input
                type="range"
                min={4}
                max={20}
                step={2}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="w-full accent-emerald-600 mt-1"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                { label: 'परवलय', a: 'x^2 - 4', b: '2*x + 1' },
                { label: 'त्रिकोणमिति', a: '3*sin(x)', b: '2*cos(x)' },
                { label: 'रैखिक युग्म', a: 'x + 2', b: '-x + 4' },
              ].map((preset) => (
                <button
                  key={preset.label}
                  onClick={() => {
                    setFn1(preset.a);
                    setFn2(preset.b);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200 hover:bg-amber-50"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 chalkboard-surface rounded-2xl p-3 border-2 border-[#6B4423]">
            <svg viewBox="0 0 360 280" className="w-full h-auto max-h-72 mx-auto">
              {/* Grid lines */}
              {[-3, -2, -1, 1, 2, 3].map((n) => (
                <React.Fragment key={n}>
                  <line x1={180 + n * 40} y1="15" x2={180 + n * 40} y2="265" stroke="rgba(255,255,255,0.08)" />
                  <line x1="20" y1={140 + n * 35} x2="340" y2={140 + n * 35} stroke="rgba(255,255,255,0.08)" />
                </React.Fragment>
              ))}
              {/* Axes */}
              <line x1="20" y1="140" x2="340" y2="140" stroke="#94A3B8" strokeWidth="1.5" />
              <line x1="180" y1="15" x2="180" y2="265" stroke="#94A3B8" strokeWidth="1.5" />
              <text x="334" y="132" fill="#CBD5E1" fontSize="11">x</text>
              <text x="186" y="24" fill="#CBD5E1" fontSize="11">y</text>

              <polyline
                points={buildPlotPoints(fn1, zoom)}
                fill="none"
                stroke="#FDE047"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              <polyline
                points={buildPlotPoints(fn2, zoom)}
                fill="none"
                stroke="#7DD3FC"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>
          </div>
        </div>
      )}
    </div>
  );
};

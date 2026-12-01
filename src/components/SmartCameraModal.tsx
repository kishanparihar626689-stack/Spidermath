import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Crop,
  ImagePlus,
  Loader2,
  Mic,
  MicOff,
  RotateCw,
  ScanText,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { SUBJECTS } from '../data/curriculum';
import { unlockOutputAudio } from '../utils/liveAudio';
import { MathText } from './MathText';

interface QueuedImage {
  id: string;
  rawSrc: string;
  rotation: number;
  enhance: boolean;
  cropMargin: number; // percentage trimmed from edges (0 to 25)
}

interface SmartCameraModalProps {
  isOpen: boolean;
  initialMode: 'camera' | 'upload' | 'ask';
  onClose: () => void;
  onSolveQuestion: (payload: {
    question: string;
    subject: string;
    images?: Array<{ data: string; mimeType: string }>;
  }) => void;
}

async function processImageToBase64(item: QueuedImage): Promise<{ data: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const rad = (item.rotation * Math.PI) / 180;
      const isSwapped = item.rotation % 180 !== 0;
      const cropFactor = (100 - item.cropMargin * 2) / 100;
      const sx = img.width * (item.cropMargin / 100);
      const sy = img.height * (item.cropMargin / 100);
      const sw = Math.max(40, img.width * cropFactor);
      const sh = Math.max(40, img.height * cropFactor);

      const maxDim = 768;
      const scale = Math.min(1, maxDim / Math.max(sw, sh));
      const dw = Math.round(sw * scale);
      const dh = Math.round(sh * scale);

      const canvas = document.createElement('canvas');
      canvas.width = isSwapped ? dh : dw;
      canvas.height = isSwapped ? dw : dh;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas unavailable'));
        return;
      }

      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(rad);
      ctx.drawImage(img, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);

      const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
      resolve({
        data: dataUrl.split(',')[1] || '',
        mimeType: 'image/jpeg',
      });
    };
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = item.rawSrc;
  });
}

export const SmartCameraModal: React.FC<SmartCameraModalProps> = ({
  isOpen,
  initialMode,
  onClose,
  onSolveQuestion,
}) => {
  const [tab, setTab] = useState<'camera' | 'upload' | 'ask'>(initialMode);
  const [images, setImages] = useState<QueuedImage[]>([]);
  const [activeImgIdx, setActiveImgIdx] = useState(0);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [clarityNote, setClarityNote] = useState<string | null>(null);
  const [questionText, setQuestionText] = useState('');
  const [selectedSubject, setSelectedSubject] = useState('Auto-detect');
  const [isListening, setIsListening] = useState(false);
  const [autoTeachOnUpload, setAutoTeachOnUpload] = useState(true);

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }
    setTab(initialMode);
    setOcrError(null);
    if (initialMode === 'camera') {
      startCamera();
    } else {
      stopCamera();
    }
    return () => stopCamera();
  }, [isOpen, initialMode]);

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('इस डिवाइस/ब्राउज़र में लाइव कैमरा समर्थित नहीं है। कृपया गैलरी से फ़ोटो चुनें।');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setCameraActive(true);
    } catch {
      setCameraError('कैमरा अनुमति नहीं मिली या कैमरा उपलब्ध नहीं है। आप नीचे से फ़ोटो अपलोड कर सकते हैं।');
      setCameraActive(false);
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const runDirectAutoTeach = async (itemsToProcess: QueuedImage[]) => {
    if (itemsToProcess.length === 0) return;
    unlockOutputAudio();
    setOcrLoading(true);
    setOcrError(null);
    try {
      const processed = await Promise.all(itemsToProcess.map(processImageToBase64));
      onSolveQuestion({
        question: questionText.trim(),
        subject: selectedSubject,
        images: processed,
      });
      setImages([]);
      setQuestionText('');
      onClose();
    } catch (err) {
      setOcrError(
        err instanceof Error ? err.message : 'फ़ोटो प्रोसेस करने में त्रुटि हुई।'
      );
    } finally {
      setOcrLoading(false);
    }
  };

  const handleCapturePhoto = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);

    const newItem: QueuedImage = {
      id: `cam-${Date.now()}`,
      rawSrc: dataUrl,
      rotation: 0,
      enhance: true,
      cropMargin: 0,
    };
    stopCamera();
    if (autoTeachOnUpload) {
      void runDirectAutoTeach([newItem]);
      return;
    }
    setImages((prev) => {
      const next = [...prev, newItem];
      setActiveImgIdx(next.length - 1);
      return next;
    });
    setTab('upload');
  };

  const handleFilesSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const fileArr = Array.from(files);
    const loaded: QueuedImage[] = [];

    fileArr.forEach((file) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const src = ev.target?.result as string;
        if (src) {
          loaded.push({
            id: `file-${Date.now()}-${Math.random()}`,
            rawSrc: src,
            rotation: 0,
            enhance: true,
            cropMargin: 0,
          });
          if (loaded.length === fileArr.length) {
            if (autoTeachOnUpload) {
              void runDirectAutoTeach(loaded);
            } else {
              setImages((prev) => {
                const next = [...prev, ...loaded];
                setActiveImgIdx(next.length - 1);
                return next;
              });
              setTab('upload');
            }
          }
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const updateActiveImage = (patch: Partial<QueuedImage>) => {
    setImages((prev) =>
      prev.map((img, i) => (i === activeImgIdx ? { ...img, ...patch } : img))
    );
  };

  const removeImage = (idx: number) => {
    setImages((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      setActiveImgIdx(Math.max(0, Math.min(activeImgIdx, next.length - 1)));
      return next;
    });
  };

  const handleRunOCR = async () => {
    if (images.length === 0) return;
    setOcrLoading(true);
    setOcrError(null);
    setClarityNote(null);

    try {
      const processed = await Promise.all(images.map(processImageToBase64));
      const res = await fetch('/api/ocr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ images: processed }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'OCR failed');
      setQuestionText(data.extractedQuestion || '');
      if (data.detectedSubject) {
        setSelectedSubject(data.detectedSubject);
      }
      if (data.clarityNoteHi) {
        setClarityNote(data.clarityNoteHi);
      }
    } catch (err) {
      setOcrError(
        err instanceof Error ? err.message : 'फ़ोटो से सवाल पढ़ने में समस्या आई। कृपया पुनः प्रयास करें।'
      );
    } finally {
      setOcrLoading(false);
    }
  };

  const handleVoiceQuestion = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setOcrError('वॉइस इनपुट के लिए Chrome या Android ब्राउज़र का उपयोग करें।');
      return;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rec = new (SpeechRec as any)();
    rec.lang = 'hi-IN';
    rec.onstart = () => setIsListening(true);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (e: any) => {
      const txt = e.results?.[0]?.[0]?.transcript;
      if (txt) {
        setQuestionText((prev) => (prev ? `${prev} ${txt}` : txt));
      }
      setIsListening(false);
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => setIsListening(false);
    rec.start();
  };

  const handleProceedToTeach = async () => {
    if (!questionText.trim() && images.length === 0) return;
    let processedImages: Array<{ data: string; mimeType: string }> | undefined;
    if (images.length > 0) {
      processedImages = await Promise.all(images.map(processImageToBase64));
    }
    onSolveQuestion({
      question: questionText.trim(),
      subject: selectedSubject,
      images: processedImages,
    });
    onClose();
  };

  if (!isOpen) return null;
  const activeImg = images[activeImgIdx];

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 w-full max-w-3xl rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Top Modal Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              स्मार्ट सवाल स्कैनर व प्रश्न दर्ज करें
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              किताब या कॉपी की हस्तलिखित फ़ोटो लें, क्रॉप करें और ब्लैकबोर्ड पर समझें
            </p>
          </div>
          <button
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="बंद करें"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Auto-Teach Toggle */}
        <div className="px-5 pt-3 flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-600 dark:text-slate-300">
            {autoTeachOnUpload
              ? 'फ़ोटो डालते ही गुरु जी अपने-आप ब्लैकबोर्ड पर पढ़ाना शुरू करेंगे'
              : 'फ़ोटो अपलोड के बाद पहले क्रॉप/एडिट करें'}
          </span>
          <button
            onClick={() => setAutoTeachOnUpload((v) => !v)}
            className={`px-3 py-1 rounded-lg font-medium whitespace-nowrap transition-colors ${
              autoTeachOnUpload
                ? 'bg-emerald-700 text-white'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            {autoTeachOnUpload ? 'ऑटो-स्टार्ट: चालू' : 'एडिट मोड: चालू'}
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-5 pt-2">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            <button
              onClick={() => {
                setTab('camera');
                startCamera();
              }}
              className={`py-2 rounded-lg text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 transition-colors ${
                tab === 'camera'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Camera className="w-4 h-4" />
              <span>कैमरा</span>
            </button>
            <button
              onClick={() => {
                stopCamera();
                setTab('upload');
              }}
              className={`py-2 rounded-lg text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 transition-colors ${
                tab === 'upload'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <ImagePlus className="w-4 h-4" />
              <span>गैलरी / संपादन ({images.length})</span>
            </button>
            <button
              onClick={() => {
                stopCamera();
                setTab('ask');
              }}
              className={`py-2 rounded-lg text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 transition-colors ${
                tab === 'ask'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Sparkles className="w-4 h-4" />
              <span>लिखें / बोलें</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {tab === 'camera' && (
            <div className="space-y-3">
              <div className="relative rounded-2xl overflow-hidden bg-slate-950 aspect-[4/3] max-h-72 w-full flex items-center justify-center border border-slate-800">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
                />
                {!cameraActive && (
                  <div className="p-6 text-center space-y-3">
                    <Camera className="w-10 h-10 text-slate-400 mx-auto" />
                    <p className="text-sm text-slate-300 max-w-sm">
                      {cameraError || 'कैमरा प्रारंभ हो रहा है...'}
                    </p>
                    <div className="flex flex-wrap justify-center gap-2">
                      <button
                        onClick={startCamera}
                        className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-semibold"
                      >
                        कैमरा पुनः प्रयास करें
                      </button>
                      <button
                        onClick={() => fileInputRef.current?.click()}
                        className="px-4 py-2 rounded-xl bg-white/10 text-white text-xs font-medium"
                      >
                        गैलरी से चुनें
                      </button>
                    </div>
                  </div>
                )}

                {cameraActive && (
                  <div className="absolute inset-x-0 bottom-4 flex justify-center">
                    <button
                      onClick={handleCapturePhoto}
                      className="h-14 px-6 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-sm shadow-lg flex items-center gap-2"
                    >
                      <Camera className="w-5 h-5" />
                      <span>फ़ोटो खींचें</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'upload' && (
            <div className="space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => handleFilesSelected(e.target.files)}
                className="hidden"
              />

              {images.length === 0 ? (
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-10 px-6 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-amber-500 dark:hover:border-amber-400 bg-slate-50 dark:bg-slate-950/50 flex flex-col items-center gap-2.5 text-center transition-colors"
                >
                  <ImagePlus className="w-9 h-9 text-amber-600 dark:text-amber-400" />
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    एक या अधिक सवालों की फ़ोटो चुनें (हाथ से लिखा या किताब)
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    JPG, PNG या मोबाइल कैमरा कैप्चर समर्थित है
                  </span>
                </button>
              ) : (
                <div className="space-y-3">
                  {/* Thumbnail Strip for Multiple Images */}
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {images.map((img, i) => (
                      <div
                        key={img.id}
                        className={`relative shrink-0 w-16 h-16 rounded-xl overflow-hidden border-2 cursor-pointer ${
                          i === activeImgIdx
                            ? 'border-amber-500'
                            : 'border-slate-200 dark:border-slate-700'
                        }`}
                        onClick={() => setActiveImgIdx(i)}
                      >
                        <img src={img.rawSrc} alt={`Question ${i + 1}`} className="w-full h-full object-cover" />
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            removeImage(i);
                          }}
                          className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center"
                          aria-label="हटाएँ"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      className="shrink-0 w-16 h-16 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center text-xs text-slate-500 hover:text-amber-600"
                    >
                      <ImagePlus className="w-4 h-4 mb-0.5" />
                      <span>और जोड़ें</span>
                    </button>
                  </div>

                  {/* Active Image Editor Preview */}
                  {activeImg && (
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-950 p-3 space-y-3">
                      <div className="relative h-52 flex items-center justify-center overflow-hidden rounded-xl bg-black">
                        <img
                          src={activeImg.rawSrc}
                          alt="Active question preview"
                          style={{
                            transform: `rotate(${activeImg.rotation}deg) scale(${
                              1 + activeImg.cropMargin / 45
                            })`,
                            filter: activeImg.enhance ? 'contrast(1.38) brightness(1.06)' : 'none',
                          }}
                          className="max-h-full max-w-full object-contain transition-transform duration-200"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-200">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() =>
                              updateActiveImage({ rotation: (activeImg.rotation + 90) % 360 })
                            }
                            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 flex items-center gap-1.5"
                          >
                            <RotateCw className="w-3.5 h-3.5" />
                            <span>90° घुमाएँ</span>
                          </button>

                          <button
                            onClick={() => updateActiveImage({ enhance: !activeImg.enhance })}
                            className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 ${
                              activeImg.enhance
                                ? 'bg-amber-500 text-slate-950 font-semibold'
                                : 'bg-slate-800 hover:bg-slate-700'
                            }`}
                          >
                            <Wand2 className="w-3.5 h-3.5" />
                            <span>स्पष्टता बढ़ाएँ</span>
                          </button>
                        </div>

                        <label className="flex items-center gap-2">
                          <Crop className="w-3.5 h-3.5 text-slate-400" />
                          <span>क्रॉप: {activeImg.cropMargin}%</span>
                          <input
                            type="range"
                            min={0}
                            max={25}
                            step={5}
                            value={activeImg.cropMargin}
                            onChange={(e) =>
                              updateActiveImage({ cropMargin: Number(e.target.value) })
                            }
                            className="w-24 accent-amber-400"
                          />
                        </label>
                      </div>
                    </div>
                  )}

                  <button
                    onClick={handleRunOCR}
                    disabled={ocrLoading}
                    className="w-full min-h-[46px] rounded-xl bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-60"
                  >
                    {ocrLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>फ़ोटो से सवाल व समीकरण पढ़े जा रहे हैं...</span>
                      </>
                    ) : (
                      <>
                        <ScanText className="w-4 h-4" />
                        <span>फ़ोटो से सवाल पहचानें (Auto-Detect OCR)</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Question Review / Edit & Direct Input Section (always reachable) */}
          <div className="space-y-2.5 pt-1">
            {ocrError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                {ocrError}
              </div>
            )}

            {clarityNote && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200">
                नोट: {clarityNote}
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                पहचाना गया / आपका सवाल (संपादित कर सकते हैं):
              </label>
              <button
                onClick={handleVoiceQuestion}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1 ${
                  isListening
                    ? 'bg-rose-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                }`}
              >
                {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                <span>{isListening ? 'सुन रहे हैं...' : 'बोलकर लिखें'}</span>
              </button>
            </div>

            <textarea
              value={questionText}
              onChange={(e) => setQuestionText(e.target.value)}
              rows={3}
              placeholder="उदाहरण: किसी संख्या के 40% में 42 जोड़ने पर वही संख्या प्राप्त होती है। संख्या ज्ञात कीजिए।"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />

            {questionText.includes('$') && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-800 dark:text-slate-200">
                <div className="text-[11px] text-slate-500 mb-1">गणितीय प्रीव्यू:</div>
                <MathText text={questionText} />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">विषय:</span>
                <select
                  value={selectedSubject}
                  onChange={(e) => setSelectedSubject(e.target.value)}
                  className="min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="Auto-detect">स्वतः पहचानें (Auto)</option>
                  {SUBJECTS.map((s) => (
                    <option key={s.id} value={s.nameEn}>
                      {s.nameHi} ({s.nameEn})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Sticky Bottom Action */}
        <div className="px-5 py-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-end gap-3">
          <button
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300"
          >
            रद्द करें
          </button>
          <button
            onClick={handleProceedToTeach}
            disabled={!questionText.trim() && images.length === 0}
            className="min-h-[44px] px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white text-sm font-semibold flex items-center gap-2 transition-colors"
          >
            <Check className="w-4 h-4" />
            <span>गुरु जी से ब्लैकबोर्ड पर समझें</span>
          </button>
        </div>
      </div>
    </div>
  );
};

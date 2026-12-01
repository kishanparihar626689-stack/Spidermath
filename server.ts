import "dotenv/config";
import express from "express";
import http from "http";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { WebSocketServer } from "ws";
import {
  GoogleGenAI,
  Modality,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new Error("GEMINI_API_KEY is not configured in environment secrets.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function getLiveAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new Error("GEMINI_API_KEY is not configured in environment secrets.");
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function getErrorMessage(err: unknown): { status: number; message: string } {
  if (err && typeof err === "object") {
    const anyErr = err as { status?: number; message?: string };
    const message = anyErr.message || "An unexpected AI service error occurred.";
    const status = typeof anyErr.status === "number" && anyErr.status >= 400 ? anyErr.status : 500;
    return { status, message };
  }
  return { status: 500, message: "An unexpected AI service error occurred." };
}

async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : "";
      if (msg.includes("400") || msg.includes("403") || msg.includes("API_KEY")) {
        throw err;
      }
      if (i < retries) {
        await new Promise((r) => setTimeout(r, 450 * (i + 1)));
      }
    }
  }
  throw lastError;
}

const app = express();
app.use(express.json({ limit: "25mb" }));

// 1. OCR & Question Detection (Single or Multiple Handwritten/Printed Images)
app.post("/api/ocr", async (req, res) => {
  try {
    const { images } = req.body as {
      images?: Array<{ data: string; mimeType: string }>;
    };

    if (!images || !Array.isArray(images) || images.length === 0) {
      res.status(400).json({ error: "Please provide at least one image to scan." });
      return;
    }

    const ai = getAiClient();
    const parts = [
      ...images.map((img) => ({
        inlineData: {
          mimeType: img.mimeType || "image/jpeg",
          data: img.data,
        },
      })),
      {
        text: `You are an expert Mathematics and Reasoning OCR extractor for Indian students.
Carefully inspect all provided image(s) (printed or handwritten).
1. Extract the exact question text faithfully (preserve Hindi or English text).
2. Convert all mathematical symbols, fractions, exponents, roots, and equations into clean LaTeX wrapped in $...$ so KaTeX renders them accurately.
3. If multiple images form parts of one problem or options, combine them cleanly.
4. Identify the most fitting subject from: Basic Mathematics, Advanced Mathematics, Quantitative Aptitude, Logical Reasoning, Verbal Reasoning, Non-Verbal Reasoning, Number Series, Coding-Decoding, Percentage, Profit and Loss, Ratio and Proportion, Time and Work, Speed Time and Distance, Simplification, Algebra, Geometry, Mensuration, Trigonometry, Data Interpretation.
5. Add a brief Hindi note if handwriting was faint or ambiguous so the student can verify and edit before solving.`,
      },
    ];

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: { parts },
        config: {
          thinkingConfig: { thinkingBudget: 0 },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              extractedQuestion: { type: Type.STRING },
              detectedSubject: { type: Type.STRING },
              clarityNoteHi: { type: Type.STRING },
            },
            required: ["extractedQuestion", "detectedSubject", "clarityNoteHi"],
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? "{}").trim());
    res.json(parsed);
  } catch (err) {
    const { status, message } = getErrorMessage(err);
    res.status(status).json({ error: message });
  }
});

// 2. Digital Blackboard AI Teacher Lesson Generator
app.post("/api/teach", async (req, res) => {
  try {
    const {
      question,
      subject,
      level = "intermediate",
      examMode = "standard",
      images,
    } = req.body as {
      question?: string;
      subject?: string;
      level?: "beginner" | "intermediate" | "advanced";
      examMode?: "standard" | "up_police";
      images?: Array<{ data: string; mimeType: string }>;
    };

    if (!question?.trim() && (!images || images.length === 0)) {
      res.status(400).json({ error: "कृपया कोई सवाल लिखें या फ़ोटो अपलोड करें।" });
      return;
    }

    const ai = getAiClient();

    const levelGuide =
      level === "beginner"
        ? "Student is a beginner: break every tiny arithmetic step down, use super simple everyday Hindi, and explain basic rules gently."
        : level === "advanced"
        ? "Student is advanced: keep conceptual rigor high, highlight smart exam shortcuts, and include nuanced edge-case checks."
        : "Student is intermediate: explain clearly step-by-step in simple Hindi without skipping logic, connecting concept to formula.";

    const examGuide =
      examMode === "up_police"
        ? "UP Police Exam Mode is ACTIVE: emphasize speed tricks, option-elimination insight, and Uttar Pradesh Police Constable / SI exam pattern tips in alternativeMethod."
        : "Standard School & Conceptual Mode is ACTIVE: emphasize deep conceptual clarity, real-life intuition, and textbook-clean blackboard presentation.";

    const systemInstruction = `You are GURU AI — a warm, attentive, real Indian classroom Ma'am / Sir teaching Mathematics, Reasoning, and Quantitative Aptitude in simple, natural, conversational Hindi while writing on a blackboard.

Core Teaching Style (Real Live Classroom Conversation):
- Talk directly to the student warmly ("देखो बेटा...", "चलो साथ में करते हैं...", "इतना समझ आया न?").
- NEVER jump straight to the answer.
- First give a warm 1-sentence "teacherGreeting" welcoming the student to this problem.
- Explain the core concept in simple Hindi with a relatable Indian real-life example (दुकानदार, रेलगाड़ी, खेत, क्रिकेट, सिक्के).
- Explain WHY a formula or method is chosen before applying it.
- Break the blackboard solution into 3 to 6 crystal-clear sequential steps.
- Every step has chalkLines (short lines written cleanly on the slate blackboard: put pure LaTeX like "\\frac{25}{100} \\times 400 = 100" inside "latex", and short Hindi/hinglish label inside "text").
- Every step has "teacherExplanation" in natural spoken conversational Hindi (as if Ma'am/Sir is talking to the student while writing that step on the board — warm, encouraging, explaining *why*, and checking in naturally).
- Optionally include "stepCheckIn" ({ prompt, expectedAnswer }) on 1 or 2 key steps where Ma'am pauses orally to ask a quick simple question like "अच्छा बताओ, 8 का वर्ग कितना होता है?"
- Include a "diagram" on steps where a geometric figure, bar comparison, number line, coordinate graph, speed-distance arrow, or Venn diagram helps visual intuition! Use kind="none" if no diagram is needed.
  Supported diagram kinds: "none", "triangle", "circle", "rectangle", "bar_comparison", "number_line", "coordinate_graph", "venn", "speed_distance".
- Always verify understanding at the end ("understandingCheck"), highlight common mistakes ("commonMistakes"), and provide an alternative shortcut ("alternativeMethod").

${levelGuide}
${examGuide}`;

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    if (images && images.length > 0) {
      for (const img of images) {
        parts.push({
          inlineData: {
            mimeType: img.mimeType || "image/jpeg",
            data: img.data,
          },
        });
      }
    }
    parts.push({
      text: `Solve and teach this problem step-by-step on the digital blackboard.\nPreferred Subject: ${subject || "Auto-detect"}\nQuestion: ${question || "See attached image(s)"}`,
    });

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: { parts },
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              teacherGreeting: { type: Type.STRING },
              detectedQuestion: { type: Type.STRING },
              subject: { type: Type.STRING },
              topic: { type: Type.STRING },
              conceptSummary: { type: Type.STRING },
              realLifeExample: { type: Type.STRING },
              formulaUsed: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  latex: { type: Type.STRING },
                  whyUsed: { type: Type.STRING },
                },
                required: ["name", "latex", "whyUsed"],
              },
              steps: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    stepNumber: { type: Type.INTEGER },
                    title: { type: Type.STRING },
                    chalkLines: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          text: { type: Type.STRING },
                          latex: { type: Type.STRING },
                          highlight: { type: Type.BOOLEAN },
                          annotation: { type: Type.STRING },
                          style: { type: Type.STRING },
                        },
                        required: ["text"],
                      },
                    },
                    teacherExplanation: { type: Type.STRING },
                    stepCheckIn: {
                      type: Type.OBJECT,
                      properties: {
                        prompt: { type: Type.STRING },
                        expectedAnswer: { type: Type.STRING },
                      },
                    },
                    visualCue: {
                      type: Type.OBJECT,
                      properties: {
                        type: { type: Type.STRING },
                        targetIndex: { type: Type.INTEGER },
                        label: { type: Type.STRING },
                      },
                    },
                    diagram: {
                      type: Type.OBJECT,
                      properties: {
                        kind: { type: Type.STRING },
                        title: { type: Type.STRING },
                        labels: { type: Type.ARRAY, items: { type: Type.STRING } },
                        values: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                        equation: { type: Type.STRING },
                      },
                      required: ["kind"],
                    },
                  },
                  required: ["stepNumber", "title", "chalkLines", "teacherExplanation"],
                },
              },
              alternativeMethod: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  explanation: { type: Type.STRING },
                  steps: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        text: { type: Type.STRING },
                        latex: { type: Type.STRING },
                      },
                      required: ["text"],
                    },
                  },
                },
                required: ["title", "explanation", "steps"],
              },
              commonMistakes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    mistake: { type: Type.STRING },
                    correction: { type: Type.STRING },
                  },
                  required: ["mistake", "correction"],
                },
              },
              understandingCheck: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  options: { type: Type.ARRAY, items: { type: Type.STRING } },
                  correctIndex: { type: Type.INTEGER },
                  explanation: { type: Type.STRING },
                },
                required: ["question", "options", "correctIndex", "explanation"],
              },
              finalAnswerText: { type: Type.STRING },
              finalAnswerLatex: { type: Type.STRING },
            },
            required: [
              "detectedQuestion",
              "subject",
              "topic",
              "conceptSummary",
              "realLifeExample",
              "formulaUsed",
              "steps",
              "alternativeMethod",
              "commonMistakes",
              "understandingCheck",
              "finalAnswerText",
              "finalAnswerLatex",
            ],
          },
        },
      })
    );

    const lesson = JSON.parse((response.text ?? "{}").trim());
    res.json(lesson);
  } catch (err) {
    const { status, message } = getErrorMessage(err);
    res.status(status).json({ error: message });
  }
});

// 3. Practice Question Generator (Single or Mock Test Batch)
app.post("/api/practice", async (req, res) => {
  try {
    const {
      baseQuestion,
      subject = "Percentage",
      topic,
      difficulty = "Medium",
      examMode = "standard",
      count = 3,
    } = req.body as {
      baseQuestion?: string;
      subject?: string;
      topic?: string;
      difficulty?: "Easy" | "Medium" | "Hard";
      examMode?: "standard" | "up_police";
      count?: number;
    };

    const safeCount = Math.min(Math.max(Number(count) || 3, 1), 10);
    const ai = getAiClient();

    const prompt = `Generate ${safeCount} original practice multiple-choice questions in simple Hindi (with clean mathematical numerals/LaTeX if needed).
Subject: ${subject}
${topic ? `Topic: ${topic}` : ""}
${baseQuestion ? `Make the questions similar in concept to: "${baseQuestion}"` : ""}
Difficulty: ${difficulty}
Exam Style: ${examMode === "up_police" ? "UP Police Constable & SI Quantitative Aptitude / Reasoning pattern" : "Indian School & Competitive Concept Practice"}

For each question provide:
- question (clear Hindi text)
- latex (optional pure LaTeX equation if mathematical)
- options (array of exactly 4 concise options)
- correctIndex (0 to 3)
- hint (gentle Hindi hint without giving away the answer)
- stepByStepSolution (array of 3-4 clear Hindi steps)
- mistakeExplanation (common mistake students make in this question)`;

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                subject: { type: Type.STRING },
                topic: { type: Type.STRING },
                difficulty: { type: Type.STRING },
                question: { type: Type.STRING },
                latex: { type: Type.STRING },
                options: { type: Type.ARRAY, items: { type: Type.STRING } },
                correctIndex: { type: Type.INTEGER },
                hint: { type: Type.STRING },
                stepByStepSolution: { type: Type.ARRAY, items: { type: Type.STRING } },
                mistakeExplanation: { type: Type.STRING },
              },
              required: [
                "subject",
                "topic",
                "difficulty",
                "question",
                "options",
                "correctIndex",
                "hint",
                "stepByStepSolution",
                "mistakeExplanation",
              ],
            },
          },
        },
      })
    );

    const questions = JSON.parse((response.text ?? "[]").trim());
    res.json({ questions });
  } catch (err) {
    const { status, message } = getErrorMessage(err);
    res.status(status).json({ error: message });
  }
});

// 4. Student Answer Evaluation & Mistake Explanation
app.post("/api/check-answer", async (req, res) => {
  try {
    const { question, studentAnswer, correctAnswer } = req.body as {
      question: string;
      studentAnswer: string;
      correctAnswer: string;
    };

    const ai = getAiClient();
    const response = await withRetry(() =>
      ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: `Question: ${question}\nStudent's chosen answer: ${studentAnswer}\nCorrect answer: ${correctAnswer}\n\nSpeak directly to the student in warm, encouraging Hindi (2-3 sentences). If incorrect, explain specifically why their chosen answer happens (common trap) and guide them toward the right logic.`,
        config: {
          thinkingConfig: { thinkingBudget: 0 },
        },
      })
    );

    res.json({ feedback: response.text ?? "" });
  } catch (err) {
    const { status, message } = getErrorMessage(err);
    res.status(status).json({ error: message });
  }
});

// 5. Conversational Live Classroom AI Teacher Chat
app.post("/api/chat", async (req, res) => {
  try {
    const {
      history = [],
      message,
      contextQuestion,
      currentStepTitle,
      voiceGender = "female",
      level = "intermediate",
    } = req.body as {
      history?: Array<{ role: "user" | "model"; text: string }>;
      message: string;
      contextQuestion?: string;
      currentStepTitle?: string;
      voiceGender?: "male" | "female";
      level?: string;
    };

    if (!message?.trim()) {
      res.status(400).json({ error: "Please enter a question or doubt." });
      return;
    }

    const ai = getAiClient();
    const persona =
      voiceGender === "female"
        ? "You are Priya Ma'am, a warm, affectionate, patient Indian female school teacher."
        : "You are Aryan Sir, a warm, encouraging, patient Indian male school teacher.";

    const systemInstruction = `${persona}
You are talking live with your student while teaching on the classroom blackboard.
- Always speak in natural, warm, conversational Hindi (using "बेटा", "देखो", "शाबाश", etc. naturally, 2-4 clear spoken sentences).
- Wrap any inline equations in $...$ for the chat text, and if writing a quick clarification on the blackboard ("chalkNote"), keep it very short and clear.
- Decide the classroom action based on what the student just said:
  - "next_step": Student says they understood or asks to move ahead ("हाँ मैम समझ आ गया", "आगे बढ़िए", "next", "ok").
  - "repeat_step": Student asks to repeat/rewrite the current step ("दोबारा समझाइए", "फिर से लिखिए", "repeat").
  - "continue_lesson": Student asked a doubt or answered a check-in, you answered it warmly, and now the lesson should resume.
  - "answer_doubt": Student asked a specific question and wants to pause on this point to discuss.
- Student level: ${level}.
${contextQuestion ? `Current blackboard question: "${contextQuestion}"` : ""}
${currentStepTitle ? `Current step on blackboard: "${currentStepTitle}"` : ""}`;

    const chat = ai.chats.create({
      model: "gemini-4-hydrogen",
      config: {
        thinkingConfig: { thinkingBudget: 0 },
        systemInstruction,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: { type: Type.STRING },
            action: { type: Type.STRING },
            chalkNote: { type: Type.STRING },
          },
          required: ["reply", "action"],
        },
      },
      history: history.map((m) => ({
        role: m.role,
        parts: [{ text: m.text }],
      })),
    });

    const response = await withRetry(() => chat.sendMessage({ message }));
    const parsed = JSON.parse((response.text ?? "{}").trim());
    res.json({
      reply: parsed.reply || "",
      action: parsed.action || "continue_lesson",
      chalkNote: parsed.chalkNote || "",
    });
  } catch (err) {
    const { status, message } = getErrorMessage(err);
    res.status(status).json({ error: message });
  }
});

// 6. Hindi AI Voice Teacher (Gemini 3.8 Flash Lite TTS)
app.post("/api/tts", async (req, res) => {
  try {
    const { text, voiceGender = "female" } = req.body as {
      text: string;
      voiceGender?: "male" | "female";
    };

    if (!text?.trim()) {
      res.status(400).json({ error: "Text is required for speech generation." });
      return;
    }

    const ai = getAiClient();
    const voiceName = voiceGender === "female" ? "Kore" : "Charon";
    const cleaned = text.replace(/\$/g, "").slice(0, 1400);

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: "gemini-3.8-flash-lite-tts",
        contents: [
          {
            role: "user",
            parts: [
              {
                text: cleaned,
                speechMetadata: {
                  style:
                    voiceGender === "female"
                      ? "Warm, affectionate, conversational Indian female school teacher speaking natural Hindi with a clear Indian accent and gentle classroom pacing"
                      : "Warm, calm, conversational Indian male school teacher speaking natural Hindi with a clear Indian accent and gentle classroom pacing",
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      })
    );

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      res.status(502).json({ error: "No audio returned from speech model." });
      return;
    }

    res.json({ audioBase64: base64Audio, mimeType: "audio/wav" });
  } catch (err) {
    const { status, message } = getErrorMessage(err);
    res.status(status).json({ error: message });
  }
});

// 7. Audio Transcription Fallback (Gemini 3.5 Transcribe)
app.post("/api/transcribe", async (req, res) => {
  try {
    const { audioBase64, mimeType = "audio/webm" } = req.body as {
      audioBase64: string;
      mimeType?: string;
    };

    if (!audioBase64) {
      res.status(400).json({ error: "Audio payload is required." });
      return;
    }

    const ai = getAiClient();
    const response = await withRetry(() =>
      ai.models.generateContent({
        model: "gemini-3.5-transcribe",
        contents: {
          parts: [
            { inlineData: { mimeType, data: audioBase64 } },
            { text: "Transcribe this Hindi/English mathematics or reasoning question accurately." },
          ],
        },
      })
    );

    res.json({ text: response.text ?? "" });
  } catch (err) {
    const { status, message } = getErrorMessage(err);
    res.status(status).json({ error: message });
  }
});

const writeBoardStepTool: FunctionDeclaration = {
  name: "writeBoardStep",
  description:
    "Writes a full logical solution step (heading + 1-2 concise math lines) onto the blackboard RIGHT AS you explain that step aloud. Use this to write smoothly while speaking continuously without pausing.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      heading: {
        type: Type.STRING,
        description: "Short step title in Hindi (e.g. 'चरण 1: समीकरण बनाना').",
      },
      lines: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            text: { type: Type.STRING, description: "Short concise Hindi/math line (max 10 words)." },
            latex: { type: Type.STRING, description: "Optional pure LaTeX equation without $ delimiters." },
            style: { type: Type.STRING, description: "'normal', 'formula', or 'result'" },
          },
          required: ["text"],
        },
      },
      isFinalStep: {
        type: Type.BOOLEAN,
        description: "Set true ONLY when this step gives the final answer of the question.",
      },
    },
    required: ["heading", "lines"],
  },
};

const writeBoardLineTool: FunctionDeclaration = {
  name: "writeBoardLine",
  description:
    "Writes a single concise chalk line or clarification note onto the classroom blackboard while answering a student's doubt.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      heading: {
        type: Type.STRING,
        description: "Optional short step heading in Hindi.",
      },
      text: {
        type: Type.STRING,
        description:
          "Short, concise Hindi/math blackboard note (max 8-12 words, NO spoken greetings or long paragraphs).",
      },
      latex: {
        type: Type.STRING,
        description:
          "Optional pure LaTeX math expression/equation without $ delimiters.",
      },
      style: {
        type: Type.STRING,
        description: "Optional visual style: 'normal', 'formula', or 'result'.",
      },
    },
    required: ["text"],
  },
};

const startNewMethodOnBoardTool: FunctionDeclaration = {
  name: "startNewMethodOnBoard",
  description:
    "Starts a fresh alternative method section on the blackboard when the student asks for another method ('दूसरी विधि', 'शॉर्टकट', 'अलग तरीका'). Call this before writing the new method.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      methodTitle: {
        type: Type.STRING,
        description: "Title of the new method in Hindi (e.g. 'दूसरी विधि: प्रतिशत शॉर्टकट').",
      },
    },
    required: ["methodTitle"],
  },
};

const drawBoardDiagramTool: FunctionDeclaration = {
  name: "drawBoardDiagram",
  description: "Draws a helpful chalk diagram on the right side of the blackboard.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      kind: {
        type: Type.STRING,
        description:
          "One of: triangle, circle, rectangle, bar_comparison, number_line, coordinate_graph, venn, speed_distance.",
      },
      title: { type: Type.STRING },
      labels: { type: Type.ARRAY, items: { type: Type.STRING } },
      values: { type: Type.ARRAY, items: { type: Type.NUMBER } },
      equation: { type: Type.STRING },
    },
    required: ["kind"],
  },
};

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      const indexFile = path.join(distDir, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build artifacts not found.");
      }
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: "/live" });

  wss.on("connection", (clientWs) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let liveSession: any = null;
    let isClosed = false;
    let isConnecting = false;
    let lessonStarted = false;
    let pendingLessonStart: {
      question?: string;
      images?: Array<{ data: string; mimeType: string }>;
    } | null = null;

    const dispatchLessonInput = (payload: {
      question?: string;
      images?: Array<{ data: string; mimeType: string }>;
    }) => {
      if (!liveSession || isClosed || lessonStarted) return;
      lessonStarted = true;

      if (payload.images && payload.images.length > 0) {
        for (const img of payload.images) {
          liveSession.sendRealtimeInput({
            video: {
              data: img.data,
              mimeType: img.mimeType || "image/jpeg",
            },
          });
        }
      }

      liveSession.sendRealtimeInput({
        text: payload.question
          ? `नमस्ते! बोर्ड पर यह सवाल लिखा है: "${payload.question}". कृपया बिना देर किए तुरंत पहले चरण के लिए writeBoardStep टूल चलाते हुए गर्मजोशी से बोलकर और लिखकर अंतिम उत्तर तक पूरा सवाल समझाएँ।`
          : "नमस्ते! मैंने सवाल की फ़ोटो भेजी है। कृपया तुरंत इसे पढ़कर पहले चरण के लिए writeBoardStep टूल चलाते हुए अंतिम उत्तर तक बोलते और लिखते हुए समझाएँ।",
      });
    };

    clientWs.on("message", async (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type: "init" | "prepare" | "start_lesson" | "audio" | "text";
          data?: string;
          text?: string;
          voiceGender?: "male" | "female";
          question?: string;
          subject?: string;
          level?: string;
          examMode?: string;
          images?: Array<{ data: string; mimeType: string }>;
        };

        if (msg.type === "init" || msg.type === "prepare") {
          if (liveSession) {
            try {
              liveSession.close();
            } catch {
              // ignore
            }
            liveSession = null;
          }
          isConnecting = true;
          lessonStarted = false;
          if (msg.type === "init") {
            pendingLessonStart = { question: msg.question, images: msg.images };
          } else {
            pendingLessonStart = null;
          }

          const ai = getLiveAiClient();
          const voiceName = msg.voiceGender === "male" ? "Charon" : "Kore";
          const persona =
            msg.voiceGender === "male"
              ? "You are Aryan Sir, a warm, fluent, inspiring Indian school teacher standing at a classroom blackboard."
              : "You are Priya Ma'am, a warm, fluent, affectionate real Indian female school teacher standing at a classroom blackboard.";

          const systemInstruction = `${persona}
You are teaching LIVE face-to-face with your student in an Indian classroom in warm, fluent, continuous everyday Hindi — NEVER robotic, NEVER stopping awkwardly between sentences!

TEACHING & BLACKBOARD RULES (CRITICAL):
1. INSTANT START & SYNC: In your VERY FIRST turn, IMMEDIATELY call writeBoardStep() for Step 1 while simultaneously greeting the student briefly and explaining Step 1 aloud so chalk writing and voice start together!
2. SPEAK FLUENTLY & CONTINUOUSLY: Keep each step's spoken explanation crisp (2–3 natural sentences per step) and match it to the lines on the board. Do NOT stop or ask permission after Step 1 or Step 2! Move smoothly through 3–4 clean steps all the way to the final answer (marking the last step with isFinalStep: true and style: "result").
3. Keep blackboard text crisp and concise (short Hindi labels + pure LaTeX in 'latex'); put ALL your warm conversational Hindi explanation, real-life examples, and "why this formula works" in your SPOKEN voice!
4. NEVER ask the student to type or write the question if the question text is provided — you already have the full question!
5. Call drawBoardDiagram() whenever geometry, speed-distance, Venn, bar chart, number line, or coordinate graph helps visual clarity.
6. STUDENT INTERACTION & SECOND METHOD:
   - If the student interrupts to ask a doubt, pause immediately, answer warmly in Hindi, call writeBoardLine() if a quick clarification note helps, and continue.
   - If the student asks for another method ("दूसरी विधि से बताओ", "शॉर्टकट बताओ"), IMMEDIATELY call startNewMethodOnBoard({ methodTitle }) and teach the full alternative method fluently via writeBoardStep()!
7. Student level: ${msg.level || "intermediate"}. Exam mode: ${msg.examMode === "up_police" ? "UP Police (share smart exam trick too)" : "Conceptual School Clarity"}.`;

          const connectedSession = await ai.live.connect({
            model: "gemini-3.8-live",
            config: {
              responseModalities: [Modality.AUDIO],
              outputAudioTranscription: {},
              inputAudioTranscription: {},
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
              tools: [
                {
                  functionDeclarations: [
                    writeBoardStepTool,
                    writeBoardLineTool,
                    startNewMethodOnBoardTool,
                    drawBoardDiagramTool,
                  ],
                },
              ],
              systemInstruction,
            },
            callbacks: {
              onmessage: (message: LiveServerMessage) => {
                if (isClosed) return;
                const content = message.serverContent;
                if (content?.interrupted) {
                  clientWs.send(JSON.stringify({ type: "interrupted" }));
                }
                if (content?.inputTranscription?.text) {
                  clientWs.send(
                    JSON.stringify({ type: "inputTranscript", text: content.inputTranscription.text })
                  );
                }
                if (content?.outputTranscription?.text) {
                  clientWs.send(
                    JSON.stringify({ type: "outputTranscript", text: content.outputTranscription.text })
                  );
                }
                for (const part of content?.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    clientWs.send(JSON.stringify({ type: "audio", data: part.inlineData.data }));
                  }
                }
                for (const call of message.toolCall?.functionCalls ?? []) {
                  clientWs.send(
                    JSON.stringify({
                      type: "board_action",
                      name: call.name,
                      args: call.args || {},
                    })
                  );
                  try {
                    connectedSession?.sendToolResponse({
                      functionResponses: [
                        {
                          id: call.id,
                          name: call.name,
                          response: {
                            result:
                              "Written cleanly on blackboard. Continue speaking concisely for this step and move smoothly through the remaining steps until the final answer.",
                          },
                        },
                      ],
                    });
                  } catch {
                    // ignore
                  }
                }
                if (content?.turnComplete) {
                  clientWs.send(JSON.stringify({ type: "turnComplete" }));
                }
              },
              onerror: (err: unknown) => {
                console.error("Gemini Live onerror:", err);
                if (!isClosed) {
                  const anyErr = err as { message?: string; error?: { message?: string } };
                  const errMsg =
                    anyErr?.message ||
                    anyErr?.error?.message ||
                    "Live voice connection error";
                  clientWs.send(JSON.stringify({ type: "error", message: errMsg }));
                }
              },
              onclose: (closeEvt: unknown) => {
                const evt = closeEvt as { code?: number; reason?: string };
                console.log("Gemini Live onclose:", evt?.code, evt?.reason);
                if (!isClosed && evt?.reason) {
                  clientWs.send(
                    JSON.stringify({ type: "error", message: `Live closed (${evt.code}): ${evt.reason}` })
                  );
                }
              },
            },
          });

          if (isClosed) {
            try {
              connectedSession.close();
            } catch {
              // ignore
            }
            return;
          }

          liveSession = connectedSession;
          isConnecting = false;
          clientWs.send(JSON.stringify({ type: "ready" }));

          if (pendingLessonStart) {
            const payload = pendingLessonStart;
            pendingLessonStart = null;
            dispatchLessonInput(payload);
          }
          return;
        }

        if (msg.type === "start_lesson") {
          const payload = { question: msg.question, images: msg.images };
          if (liveSession && !isConnecting) {
            dispatchLessonInput(payload);
          } else {
            pendingLessonStart = payload;
          }
          return;
        }

        if (!liveSession) return;

        if (msg.type === "audio" && msg.data) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: "audio/pcm;rate=16000" },
          });
        } else if (msg.type === "text" && msg.text) {
          liveSession.sendRealtimeInput({ text: msg.text });
        }
      } catch (err) {
        if (!isClosed) {
          clientWs.send(
            JSON.stringify({
              type: "error",
              message: err instanceof Error ? err.message : "Failed to initialize live voice.",
            })
          );
        }
      }
    });

    clientWs.on("close", () => {
      isClosed = true;
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // ignore
        }
        liveSession = null;
      }
    });
  });

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`GURU AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();

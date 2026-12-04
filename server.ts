import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import express, { Request, Response, NextFunction } from 'express';
import { GoogleGenAI, Type } from '@google/genai';

const PORT = 3000;
const MODEL_NAME = 'gemini-4-hydrogen';

interface FirebaseConfigFile {
  apiKey?: string;
  projectId?: string;
}

function loadFirebaseWebApiKey(): string {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as FirebaseConfigFile;
    return parsed.apiKey ?? '';
  } catch {
    return '';
  }
}

const FIREBASE_WEB_API_KEY = loadFirebaseWebApiKey();

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Check Settings > Secrets in AI Studio.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface AuthenticatedRequest extends Request {
  verifiedUid?: string;
  verifiedEmail?: string;
}

async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Authorization Bearer token.' });
    return;
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 8192) {
    res.status(401).json({ error: 'Invalid authentication token.' });
    return;
  }

  if (!FIREBASE_WEB_API_KEY) {
    res.status(500).json({ error: 'Firebase configuration is missing on the server.' });
    return;
  }

  try {
    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
        FIREBASE_WEB_API_KEY
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );

    if (!verifyRes.ok) {
      res.status(401).json({ error: 'Authentication token is invalid or expired.' });
      return;
    }

    const data = (await verifyRes.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const verifiedUser = data.users?.[0];
    if (!verifiedUser?.localId) {
      res.status(401).json({ error: 'Unable to verify user identity.' });
      return;
    }

    req.verifiedUid = verifiedUser.localId;
    req.verifiedEmail = verifiedUser.email ?? '';
    next();
  } catch {
    res.status(500).json({ error: 'Unable to verify authentication right now.' });
  }
}

function clampString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function formatAiError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : 'AI request failed.';
  if (msg.includes('GEMINI_API_KEY')) {
    return { status: 503, message: msg };
  }
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
    return { status: 429, message: 'AI quota reached temporarily. Please try again shortly.' };
  }
  if (msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'Please check your GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  return { status: 500, message: msg };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/ai/morning-brief', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const contextText = clampString(JSON.stringify(body), 16000);
      const ai = getAiClient();

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Analyze this user's live workspace snapshot and produce a crisp morning briefing.\n\nSnapshot JSON:\n${contextText}`,
        config: {
          systemInstruction:
            'You are a concise executive day planner. Return plain, practical guidance grounded strictly in the provided emails, calendar events, tasks, reminders, and health metrics. Never invent emails or events not present in the snapshot.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: {
                type: Type.STRING,
                description: 'One short sentence summarizing the shape of the day ahead.',
              },
              priorities: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Exactly 3 concrete, actionable top priorities for today.',
              },
              followUpAlert: {
                type: Type.STRING,
                description: 'One concise note about overdue Waiting on Reply threads or urgent meetings.',
              },
              pacingTip: {
                type: Type.STRING,
                description: 'One practical wellbeing or break pacing tip based on work/screen/exercise/cycle context.',
              },
            },
            required: ['headline', 'priorities', 'followUpAlert', 'pacingTip'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/ai/thread-assist', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const subject = clampString(body.subject, 300);
      const senderName = clampString(body.senderName, 160);
      const tone = clampString(body.tone, 40) || 'concise';
      const bucket = clampString(body.bucket, 40) || 'action';
      const messagesSummary = clampString(body.messagesSummary, 14000);

      if (!subject || !messagesSummary) {
        res.status(400).json({ error: 'Thread subject and messages are required.' });
        return;
      }

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Thread bucket: ${bucket}\nRequested reply tone: ${tone}\nCounterparty: ${senderName}\nSubject: ${subject}\n\nMessages:\n${messagesSummary}`,
        config: {
          systemInstruction:
            'Summarize the email thread clearly and draft a natural, ready-to-edit email reply matching the requested tone. Keep the reply free of placeholders like [Insert Here] unless genuinely missing a specific fact; sign off simply as "Best,".',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {
                type: Type.STRING,
                description: '2 sentence summary of what happened and what is needed.',
              },
              actionItems: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Up to 3 concrete action items or open questions from the thread.',
              },
              draftReply: {
                type: Type.STRING,
                description: 'Ready-to-send plain text reply body.',
              },
            },
            required: ['summary', 'actionItems', 'draftReply'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/ai/parse-capture', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const input = clampString(body.input, 1000);
      const localNowIso = clampString(body.localNowIso, 60);

      if (!input) {
        res.status(400).json({ error: 'Please enter a command or note to organize.' });
        return;
      }

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Current local date/time: ${localNowIso}\nUser entry: "${input}"`,
        config: {
          systemInstruction:
            'Classify the user entry into one workspace item kind: "event" (calendar meeting/appointment), "task" (Google Task to-do), "reminder" (timed alarm reminder), "note" (memo/reference), "exercise" (workout/movement log), or "work" (work/screen time log). Output clean ISO-8601 local-compatible datetime or YYYY-MM-DD when appropriate.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              kind: {
                type: Type.STRING,
                description: 'One of: event, task, reminder, note, exercise, work',
              },
              title: {
                type: Type.STRING,
                description: 'Concise title or activity name.',
              },
              notes: {
                type: Type.STRING,
                description: 'Details or body content if applicable.',
              },
              dateTimeIso: {
                type: Type.STRING,
                description: 'ISO datetime string (e.g. 2026-11-28T15:00:00) for events or reminders, or empty string.',
              },
              durationMinutes: {
                type: Type.INTEGER,
                description: 'Duration in minutes (e.g. 30 for meetings or workouts).',
              },
              category: {
                type: Type.STRING,
                description: 'For notes: Work, Meeting, Personal, or Idea.',
              },
              intensity: {
                type: Type.STRING,
                description: 'For exercise: light, moderate, or vigorous.',
              },
            },
            required: ['kind', 'title', 'notes', 'dateTimeIso', 'durationMinutes', 'category', 'intensity'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/ai/health-insights', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const healthPayload = clampString(JSON.stringify(body), 8000);
      const ai = getAiClient();

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Daily health & work rhythm snapshot:\n${healthPayload}`,
        config: {
          systemInstruction:
            'Provide supportive, non-medical lifestyle and pacing guidance based on logged work time, screen time, hydration, exercise, and optional menstrual cycle phase. Keep advice practical, concise, and grounded in the numbers provided.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              statusLine: {
                type: Type.STRING,
                description: 'One clear sentence summarizing today’s work-rest balance.',
              },
              recommendations: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Three short, specific actions for the next few hours.',
              },
            },
            required: ['statusLine', 'recommendations'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Daybreak Workspace server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

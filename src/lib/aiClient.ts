import { getFirebaseIdToken } from './firebaseAuth';
import {
  HealthInsightsResult,
  MorningBriefResult,
  ParsedCaptureResult,
  ThreadAssistResult,
} from '../types/workspace';

async function postAi<T>(endpoint: string, payload: unknown): Promise<T> {
  const idToken = await getFirebaseIdToken();
  if (!idToken) {
    throw new Error('Please sign in with Google to use AI workspace features.');
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
  });

  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `AI request failed (${response.status})`);
  }
  return data;
}

export async function generateMorningBrief(snapshot: {
  actionNeeded: Array<{ sender: string; subject: string; snippet: string }>;
  waitingOnReply: Array<{ sender: string; subject: string; waitingDays: number }>;
  fyiCount: number;
  upcomingEvents: Array<{ summary: string; startTime: string }>;
  openTasks: Array<{ title: string; dueIso?: string }>;
  activeReminders: Array<{ title: string; dueTime: string }>;
  healthToday: {
    workMinutes: number;
    screenMinutes: number;
    exerciseMinutes: number;
    cyclePhase?: string;
  };
}): Promise<MorningBriefResult> {
  return postAi<MorningBriefResult>('/api/ai/morning-brief', snapshot);
}

export async function assistWithThread(params: {
  subject: string;
  senderName: string;
  bucket: string;
  tone: 'concise' | 'warm' | 'followup';
  messagesSummary: string;
}): Promise<ThreadAssistResult> {
  return postAi<ThreadAssistResult>('/api/ai/thread-assist', params);
}

export async function parseQuickCapture(
  input: string,
  localNowIso: string
): Promise<ParsedCaptureResult> {
  return postAi<ParsedCaptureResult>('/api/ai/parse-capture', { input, localNowIso });
}

export async function generateHealthInsights(payload: {
  workMinutes: number;
  workGoalMinutes: number;
  screenMinutes: number;
  screenLimitMinutes: number;
  exerciseMinutes: number;
  exerciseGoalMinutes: number;
  waterGlasses: number;
  cyclePhase?: string;
  cycleDay?: number;
  symptoms?: string[];
}): Promise<HealthInsightsResult> {
  return postAi<HealthInsightsResult>('/api/ai/health-insights', payload);
}

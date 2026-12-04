import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from './firebaseAuth';
import {
  DailyHealthLog,
  EventAlarmOverride,
  ExerciseEntry,
  ExerciseIntensity,
  FlowLevel,
  NoteCategory,
  ReminderRepeat,
  WorkspaceNote,
  WorkspacePreferences,
  WorkspaceReminder,
} from '../types/workspace';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: Array<{
      providerId?: string | null;
      email?: string | null;
    }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function getTodayDateKey(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function toSafeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

function timestampToMs(ts: unknown): number {
  if (ts instanceof Timestamp) return ts.toMillis();
  return Date.now();
}

export function defaultPreferences(userId: string): WorkspacePreferences {
  return {
    userId,
    alarmEnabled: true,
    alarmLeadMinutes: 5,
    breakIntervalMinutes: 60,
    dailyWorkGoalMinutes: 480,
    dailyExerciseGoalMinutes: 30,
    dailyScreenLimitMinutes: 540,
    cycleTrackingEnabled: false,
    cycleLengthDays: 28,
    periodLengthDays: 5,
    lastPeriodStart: '',
  };
}

export function defaultDailyHealthLog(userId: string, dateKey: string): DailyHealthLog {
  return {
    userId,
    dateKey,
    workMinutes: 0,
    screenMinutes: 0,
    waterGlasses: 0,
    flowLevel: 'none',
    mood: '',
    symptoms: [],
    notes: '',
  };
}

// --- Preferences ---
export function subscribePreferences(
  userId: string,
  onData: (prefs: WorkspacePreferences) => void,
  onError?: (err: Error) => void
) {
  const path = `users/${userId}/preferences/workspace`;
  const ref = doc(db, 'users', userId, 'preferences', 'workspace');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(defaultPreferences(userId));
        return;
      }
      const d = snap.data();
      onData({
        userId,
        alarmEnabled: Boolean(d.alarmEnabled),
        alarmLeadMinutes: Number(d.alarmLeadMinutes ?? 5),
        breakIntervalMinutes: Number(d.breakIntervalMinutes ?? 60),
        dailyWorkGoalMinutes: Number(d.dailyWorkGoalMinutes ?? 480),
        dailyExerciseGoalMinutes: Number(d.dailyExerciseGoalMinutes ?? 30),
        dailyScreenLimitMinutes: Number(d.dailyScreenLimitMinutes ?? 540),
        cycleTrackingEnabled: Boolean(d.cycleTrackingEnabled),
        cycleLengthDays: Number(d.cycleLengthDays ?? 28),
        periodLengthDays: Number(d.periodLengthDays ?? 5),
        lastPeriodStart: typeof d.lastPeriodStart === 'string' ? d.lastPeriodStart : '',
      });
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch {
        // surfaced via onError
      }
    }
  );
}

export async function saveWorkspacePreferences(
  userId: string,
  nextPrefs: Partial<Omit<WorkspacePreferences, 'userId'>>
): Promise<void> {
  const path = `users/${userId}/preferences/workspace`;
  const ref = doc(db, 'users', userId, 'preferences', 'workspace');
  try {
    const existingSnap = await getDoc(ref);
    const merged = { ...defaultPreferences(userId), ...nextPrefs };
    const sanitized = {
      alarmEnabled: Boolean(merged.alarmEnabled),
      alarmLeadMinutes: Math.min(120, Math.max(0, Math.round(merged.alarmLeadMinutes))),
      breakIntervalMinutes: Math.min(240, Math.max(15, Math.round(merged.breakIntervalMinutes))),
      dailyWorkGoalMinutes: Math.min(960, Math.max(30, Math.round(merged.dailyWorkGoalMinutes))),
      dailyExerciseGoalMinutes: Math.min(
        360,
        Math.max(5, Math.round(merged.dailyExerciseGoalMinutes))
      ),
      dailyScreenLimitMinutes: Math.min(
        960,
        Math.max(30, Math.round(merged.dailyScreenLimitMinutes))
      ),
      cycleTrackingEnabled: Boolean(merged.cycleTrackingEnabled),
      cycleLengthDays: Math.min(45, Math.max(18, Math.round(merged.cycleLengthDays))),
      periodLengthDays: Math.min(12, Math.max(2, Math.round(merged.periodLengthDays))),
      lastPeriodStart: /^\d{4}-\d{2}-\d{2}$/.test(merged.lastPeriodStart)
        ? merged.lastPeriodStart
        : '',
    };

    if (!existingSnap.exists()) {
      await setDoc(ref, {
        userId,
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...sanitized,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Notes ---
export function subscribeNotes(
  userId: string,
  onData: (notes: WorkspaceNote[]) => void,
  onError?: (err: Error) => void
) {
  const path = `users/${userId}/notes`;
  const q = query(
    collection(db, 'users', userId, 'notes'),
    where('userId', '==', userId),
    orderBy('updatedAt', 'desc')
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: WorkspaceNote[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          userId: String(d.userId ?? userId),
          title: String(d.title ?? ''),
          content: String(d.content ?? ''),
          category: (d.category as NoteCategory) || 'Work',
          pinned: Boolean(d.pinned),
          createdAtMs: timestampToMs(d.createdAt),
          updatedAtMs: timestampToMs(d.updatedAt),
        };
      });
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // surfaced
      }
    }
  );
}

export async function createNote(
  userId: string,
  input: { title: string; content: string; category: NoteCategory; pinned?: boolean }
): Promise<string> {
  const path = `users/${userId}/notes`;
  try {
    const docRef = await addDoc(collection(db, 'users', userId, 'notes'), {
      userId,
      title: input.title.trim().slice(0, 200) || 'Untitled Note',
      content: input.content.slice(0, 20000),
      category: input.category,
      pinned: Boolean(input.pinned),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateNote(
  userId: string,
  noteId: string,
  patch: { title: string; content: string; category: NoteCategory; pinned: boolean }
): Promise<void> {
  const path = `users/${userId}/notes/${noteId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'notes', noteId), {
      title: patch.title.trim().slice(0, 200) || 'Untitled Note',
      content: patch.content.slice(0, 20000),
      category: patch.category,
      pinned: Boolean(patch.pinned),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteNote(userId: string, noteId: string): Promise<void> {
  const path = `users/${userId}/notes/${noteId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'notes', noteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Reminders ---
export function subscribeReminders(
  userId: string,
  onData: (reminders: WorkspaceReminder[]) => void,
  onError?: (err: Error) => void
) {
  const path = `users/${userId}/reminders`;
  const q = query(
    collection(db, 'users', userId, 'reminders'),
    where('userId', '==', userId),
    orderBy('dueAtMs', 'asc')
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: WorkspaceReminder[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          userId: String(d.userId ?? userId),
          title: String(d.title ?? ''),
          dueAtMs: Number(d.dueAtMs ?? Date.now()),
          repeat: (d.repeat as ReminderRepeat) || 'none',
          alarmEnabled: Boolean(d.alarmEnabled),
          completed: Boolean(d.completed),
          createdAtMs: timestampToMs(d.createdAt),
          updatedAtMs: timestampToMs(d.updatedAt),
        };
      });
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // surfaced
      }
    }
  );
}

export async function createReminder(
  userId: string,
  input: {
    title: string;
    dueAtMs: number;
    repeat: ReminderRepeat;
    alarmEnabled: boolean;
  }
): Promise<string> {
  const path = `users/${userId}/reminders`;
  try {
    const ref = await addDoc(collection(db, 'users', userId, 'reminders'), {
      userId,
      title: input.title.trim().slice(0, 200) || 'Reminder',
      dueAtMs: Math.max(0, Math.round(input.dueAtMs)),
      repeat: input.repeat,
      alarmEnabled: Boolean(input.alarmEnabled),
      completed: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateReminder(
  userId: string,
  reminderId: string,
  patch: Partial<Pick<WorkspaceReminder, 'title' | 'dueAtMs' | 'repeat' | 'alarmEnabled' | 'completed'>>
): Promise<void> {
  const path = `users/${userId}/reminders/${reminderId}`;
  const cleanPatch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.title !== undefined) cleanPatch.title = patch.title.trim().slice(0, 200) || 'Reminder';
  if (patch.dueAtMs !== undefined) cleanPatch.dueAtMs = Math.max(0, Math.round(patch.dueAtMs));
  if (patch.repeat !== undefined) cleanPatch.repeat = patch.repeat;
  if (patch.alarmEnabled !== undefined) cleanPatch.alarmEnabled = Boolean(patch.alarmEnabled);
  if (patch.completed !== undefined) cleanPatch.completed = Boolean(patch.completed);

  try {
    await updateDoc(doc(db, 'users', userId, 'reminders', reminderId), cleanPatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteReminder(userId: string, reminderId: string): Promise<void> {
  const path = `users/${userId}/reminders/${reminderId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'reminders', reminderId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Daily Health Logs ---
export function subscribeDailyHealthLog(
  userId: string,
  dateKey: string,
  onData: (log: DailyHealthLog) => void,
  onError?: (err: Error) => void
) {
  const path = `users/${userId}/healthLogs/${dateKey}`;
  const ref = doc(db, 'users', userId, 'healthLogs', dateKey);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(defaultDailyHealthLog(userId, dateKey));
        return;
      }
      const d = snap.data();
      onData({
        userId,
        dateKey,
        workMinutes: Number(d.workMinutes ?? 0),
        screenMinutes: Number(d.screenMinutes ?? 0),
        waterGlasses: Number(d.waterGlasses ?? 0),
        flowLevel: (d.flowLevel as FlowLevel) || 'none',
        mood: String(d.mood ?? ''),
        symptoms: Array.isArray(d.symptoms)
          ? d.symptoms.filter((s): s is string => typeof s === 'string').slice(0, 8)
          : [],
        notes: String(d.notes ?? ''),
      });
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch {
        // surfaced
      }
    }
  );
}

export async function saveDailyHealthLog(
  userId: string,
  dateKey: string,
  patch: Partial<Omit<DailyHealthLog, 'userId' | 'dateKey'>>
): Promise<void> {
  const path = `users/${userId}/healthLogs/${dateKey}`;
  const ref = doc(db, 'users', userId, 'healthLogs', dateKey);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const merged = { ...defaultDailyHealthLog(userId, dateKey), ...patch };
      await setDoc(ref, {
        userId,
        dateKey,
        workMinutes: Math.min(1440, Math.max(0, Math.round(merged.workMinutes))),
        screenMinutes: Math.min(1440, Math.max(0, Math.round(merged.screenMinutes))),
        waterGlasses: Math.min(40, Math.max(0, Math.round(merged.waterGlasses))),
        flowLevel: merged.flowLevel,
        mood: merged.mood.trim().slice(0, 60),
        symptoms: merged.symptoms.map((s) => s.trim().slice(0, 40)).filter(Boolean).slice(0, 8),
        notes: merged.notes.slice(0, 2000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const cleanPatch: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (patch.workMinutes !== undefined) {
        cleanPatch.workMinutes = Math.min(1440, Math.max(0, Math.round(patch.workMinutes)));
      }
      if (patch.screenMinutes !== undefined) {
        cleanPatch.screenMinutes = Math.min(1440, Math.max(0, Math.round(patch.screenMinutes)));
      }
      if (patch.waterGlasses !== undefined) {
        cleanPatch.waterGlasses = Math.min(40, Math.max(0, Math.round(patch.waterGlasses)));
      }
      if (patch.flowLevel !== undefined) cleanPatch.flowLevel = patch.flowLevel;
      if (patch.mood !== undefined) cleanPatch.mood = patch.mood.trim().slice(0, 60);
      if (patch.symptoms !== undefined) {
        cleanPatch.symptoms = patch.symptoms
          .map((s) => s.trim().slice(0, 40))
          .filter(Boolean)
          .slice(0, 8);
      }
      if (patch.notes !== undefined) cleanPatch.notes = patch.notes.slice(0, 2000);

      await updateDoc(ref, cleanPatch);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Exercises ---
export function subscribeExercisesForDate(
  userId: string,
  dateKey: string,
  onData: (entries: ExerciseEntry[]) => void,
  onError?: (err: Error) => void
) {
  const path = `users/${userId}/exercises`;
  const q = query(
    collection(db, 'users', userId, 'exercises'),
    where('userId', '==', userId),
    where('dateKey', '==', dateKey),
    orderBy('createdAt', 'desc')
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: ExerciseEntry[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          userId: String(d.userId ?? userId),
          dateKey: String(d.dateKey ?? dateKey),
          activity: String(d.activity ?? ''),
          durationMinutes: Number(d.durationMinutes ?? 0),
          intensity: (d.intensity as ExerciseIntensity) || 'moderate',
          notes: String(d.notes ?? ''),
          createdAtMs: timestampToMs(d.createdAt),
        };
      });
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // surfaced
      }
    }
  );
}

export async function addExerciseEntry(
  userId: string,
  dateKey: string,
  input: { activity: string; durationMinutes: number; intensity: ExerciseIntensity; notes?: string }
): Promise<void> {
  const path = `users/${userId}/exercises`;
  try {
    await addDoc(collection(db, 'users', userId, 'exercises'), {
      userId,
      dateKey,
      activity: input.activity.trim().slice(0, 80) || 'Movement',
      durationMinutes: Math.min(600, Math.max(1, Math.round(input.durationMinutes))),
      intensity: input.intensity,
      notes: (input.notes ?? '').trim().slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteExerciseEntry(userId: string, exerciseId: string): Promise<void> {
  const path = `users/${userId}/exercises/${exerciseId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'exercises', exerciseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Event Alarm Overrides ---
export function subscribeEventAlarms(
  userId: string,
  onData: (overrides: Record<string, EventAlarmOverride>) => void,
  onError?: (err: Error) => void
) {
  const path = `users/${userId}/eventAlarms`;
  const q = query(
    collection(db, 'users', userId, 'eventAlarms'),
    where('userId', '==', userId)
  );
  return onSnapshot(
    q,
    (snap) => {
      const map: Record<string, EventAlarmOverride> = {};
      for (const docSnap of snap.docs) {
        const d = docSnap.data();
        const key = String(d.eventId ?? docSnap.id);
        map[key] = {
          eventId: key,
          leadMinutes: Number(d.leadMinutes ?? 5),
          muted: Boolean(d.muted),
        };
      }
      onData(map);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // surfaced
      }
    }
  );
}

export async function saveEventAlarmOverride(
  userId: string,
  rawEventId: string,
  override: { leadMinutes: number; muted: boolean }
): Promise<void> {
  const safeId = toSafeDocId(rawEventId);
  const path = `users/${userId}/eventAlarms/${safeId}`;
  const ref = doc(db, 'users', userId, 'eventAlarms', safeId);
  try {
    const snap = await getDoc(ref);
    const leadMinutes = Math.min(120, Math.max(0, Math.round(override.leadMinutes)));
    const muted = Boolean(override.muted);
    if (!snap.exists()) {
      await setDoc(ref, {
        userId,
        eventId: safeId,
        leadMinutes,
        muted,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        leadMinutes,
        muted,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

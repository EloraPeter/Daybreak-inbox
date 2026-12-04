export type WorkspaceSection = 'overview' | 'inbox' | 'calendar' | 'tasks' | 'notes' | 'health';

export interface CalendarEventItem {
  id: string;
  summary: string;
  description: string;
  location: string;
  startMs: number;
  endMs: number;
  isAllDay: boolean;
  meetLink: string;
  htmlLink: string;
  attendeesCount: number;
  status: string;
}

export interface GoogleTaskList {
  id: string;
  title: string;
}

export interface GoogleTaskItem {
  id: string;
  taskListId: string;
  title: string;
  notes: string;
  dueIso: string;
  completed: boolean;
  updatedIso: string;
}

export type NoteCategory = 'Work' | 'Meeting' | 'Personal' | 'Idea';

export interface WorkspaceNote {
  id: string;
  userId: string;
  title: string;
  content: string;
  category: NoteCategory;
  pinned: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export type ReminderRepeat = 'none' | 'daily' | 'weekdays';

export interface WorkspaceReminder {
  id: string;
  userId: string;
  title: string;
  dueAtMs: number;
  repeat: ReminderRepeat;
  alarmEnabled: boolean;
  completed: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export type FlowLevel = 'none' | 'spotting' | 'light' | 'medium' | 'heavy';

export interface DailyHealthLog {
  dateKey: string;
  userId: string;
  workMinutes: number;
  screenMinutes: number;
  waterGlasses: number;
  flowLevel: FlowLevel;
  mood: string;
  symptoms: string[];
  notes: string;
}

export type ExerciseIntensity = 'light' | 'moderate' | 'vigorous';

export interface ExerciseEntry {
  id: string;
  userId: string;
  dateKey: string;
  activity: string;
  durationMinutes: number;
  intensity: ExerciseIntensity;
  notes: string;
  createdAtMs: number;
}

export interface WorkspacePreferences {
  userId: string;
  alarmEnabled: boolean;
  alarmLeadMinutes: number;
  breakIntervalMinutes: number;
  dailyWorkGoalMinutes: number;
  dailyExerciseGoalMinutes: number;
  dailyScreenLimitMinutes: number;
  cycleTrackingEnabled: boolean;
  cycleLengthDays: number;
  periodLengthDays: number;
  lastPeriodStart: string;
}

export interface EventAlarmOverride {
  eventId: string;
  leadMinutes: number;
  muted: boolean;
}

export interface ActiveAlarm {
  id: string;
  source: 'calendar' | 'reminder' | 'break';
  title: string;
  subtitle: string;
  triggerAtMs: number;
  meetLink?: string;
}

export interface MorningBriefResult {
  headline: string;
  priorities: string[];
  followUpAlert: string;
  pacingTip: string;
}

export interface ThreadAssistResult {
  summary: string;
  actionItems: string[];
  draftReply: string;
}

export interface ParsedCaptureResult {
  kind: 'event' | 'task' | 'reminder' | 'note' | 'exercise' | 'work';
  title: string;
  notes: string;
  dateTimeIso: string;
  durationMinutes: number;
  category: string;
  intensity: ExerciseIntensity;
}

export interface HealthInsightsResult {
  statusLine: string;
  recommendations: string[];
}

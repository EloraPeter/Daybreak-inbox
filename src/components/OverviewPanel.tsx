import { useState } from 'react';
import {
  Activity,
  ArrowRight,
  Bell,
  Calendar,
  CheckSquare,
  Mail,
  Sparkles,
} from 'lucide-react';
import { generateMorningBrief, parseQuickCapture } from '../lib/aiClient';
import { GmailThreadSummary, TriageBucket } from '../types/gmail';
import {
  CalendarEventItem,
  DailyHealthLog,
  ExerciseEntry,
  GoogleTaskItem,
  MorningBriefResult,
  NoteCategory,
  ParsedCaptureResult,
  WorkspacePreferences,
  WorkspaceReminder,
  WorkspaceSection,
} from '../types/workspace';
import { computeCycleSummary } from './HealthWellnessView';

interface OverviewPanelProps {
  threads: GmailThreadSummary[];
  events: CalendarEventItem[];
  tasks: GoogleTaskItem[];
  reminders: WorkspaceReminder[];
  healthLog: DailyHealthLog;
  exercises: ExerciseEntry[];
  preferences: WorkspacePreferences;
  workSessionSeconds: number;
  onNavigateSection: (section: WorkspaceSection, bucket?: TriageBucket) => void;
  onConfirmParsedEvent: (parsed: ParsedCaptureResult) => void;
  onConfirmParsedTask: (parsed: ParsedCaptureResult) => void;
  onSaveParsedReminder: (parsed: ParsedCaptureResult) => Promise<void>;
  onSaveParsedNote: (parsed: ParsedCaptureResult, category: NoteCategory) => Promise<void>;
  onSaveParsedExercise: (parsed: ParsedCaptureResult) => Promise<void>;
  onLogParsedWorkMinutes: (minutes: number) => Promise<void>;
}

export function OverviewPanel({
  threads,
  events,
  tasks,
  reminders,
  healthLog,
  exercises,
  preferences,
  workSessionSeconds,
  onNavigateSection,
  onConfirmParsedEvent,
  onConfirmParsedTask,
  onSaveParsedReminder,
  onSaveParsedNote,
  onSaveParsedExercise,
  onLogParsedWorkMinutes,
}: OverviewPanelProps) {
  const [brief, setBrief] = useState<MorningBriefResult | null>(null);
  const [isBriefLoading, setIsBriefLoading] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);

  const [captureInput, setCaptureInput] = useState('');
  const [isParsing, setIsParsing] = useState(false);
  const [parsedPreview, setParsedPreview] = useState<ParsedCaptureResult | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [isApplyingCapture, setIsApplyingCapture] = useState(false);

  const actionThreads = threads.filter((t) => t.bucket === 'action');
  const waitingThreads = threads.filter((t) => t.bucket === 'waiting');
  const fyiThreads = threads.filter((t) => t.bucket === 'fyi');

  const todayEvents = events.filter((ev) => {
    const d = new Date(ev.startMs);
    const now = new Date();
    return (
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate()
    );
  });

  const openTasks = tasks.filter((t) => !t.completed);
  const activeReminders = reminders.filter((r) => !r.completed);
  const exerciseMinutes = exercises.reduce((sum, e) => sum + e.durationMinutes, 0);
  const cycleSummary = computeCycleSummary(preferences);

  const handleGenerateBrief = async () => {
    setIsBriefLoading(true);
    setBriefError(null);
    try {
      const result = await generateMorningBrief({
        actionNeeded: actionThreads.slice(0, 8).map((t) => ({
          sender: t.senderName,
          subject: t.subject,
          snippet: t.snippet.slice(0, 140),
        })),
        waitingOnReply: waitingThreads.slice(0, 6).map((t) => ({
          sender: t.senderName,
          subject: t.subject,
          waitingDays: t.waitingDays,
        })),
        fyiCount: fyiThreads.length,
        upcomingEvents: todayEvents.slice(0, 8).map((ev) => ({
          summary: ev.summary,
          startTime: new Date(ev.startMs).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
        })),
        openTasks: openTasks.slice(0, 8).map((t) => ({
          title: t.title,
          dueIso: t.dueIso || undefined,
        })),
        activeReminders: activeReminders.slice(0, 6).map((r) => ({
          title: r.title,
          dueTime: new Date(r.dueAtMs).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
        })),
        healthToday: {
          workMinutes: healthLog.workMinutes + Math.floor(workSessionSeconds / 60),
          screenMinutes: healthLog.screenMinutes,
          exerciseMinutes,
          cyclePhase: cycleSummary?.phase,
        },
      });
      setBrief(result);
    } catch (err) {
      setBriefError(err instanceof Error ? err.message : 'Unable to generate morning brief.');
    } finally {
      setIsBriefLoading(false);
    }
  };

  const handleParseCapture = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!captureInput.trim()) return;
    setIsParsing(true);
    setCaptureError(null);
    setParsedPreview(null);
    try {
      const parsed = await parseQuickCapture(captureInput.trim(), new Date().toISOString());
      setParsedPreview(parsed);
    } catch (err) {
      setCaptureError(err instanceof Error ? err.message : 'Unable to parse entry.');
    } finally {
      setIsParsing(false);
    }
  };

  const handleApplyCapture = async () => {
    if (!parsedPreview) return;
    setIsApplyingCapture(true);
    try {
      if (parsedPreview.kind === 'event') {
        onConfirmParsedEvent(parsedPreview);
      } else if (parsedPreview.kind === 'task') {
        onConfirmParsedTask(parsedPreview);
      } else if (parsedPreview.kind === 'reminder') {
        await onSaveParsedReminder(parsedPreview);
      } else if (parsedPreview.kind === 'exercise') {
        await onSaveParsedExercise(parsedPreview);
      } else if (parsedPreview.kind === 'work') {
        await onLogParsedWorkMinutes(Math.max(15, parsedPreview.durationMinutes || 30));
      } else {
        const validCategories: NoteCategory[] = ['Work', 'Meeting', 'Personal', 'Idea'];
        const cat = validCategories.includes(parsedPreview.category as NoteCategory)
          ? (parsedPreview.category as NoteCategory)
          : 'Work';
        await onSaveParsedNote(parsedPreview, cat);
      }
      setParsedPreview(null);
      setCaptureInput('');
    } finally {
      setIsApplyingCapture(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-slate-50 px-5 py-6 sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* AI Quick Capture Bar */}
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
            <Sparkles className="h-4 w-4 text-blue-600" aria-hidden="true" />
            <span>AI Quick Capture</span>
            <span className="font-normal text-slate-500">
              — Type a meeting, task, reminder, note, or workout in plain language
            </span>
          </div>

          <form onSubmit={handleParseCapture} className="mt-3 flex flex-wrap gap-2.5">
            <input
              type="text"
              value={captureInput}
              onChange={(e) => setCaptureInput(e.target.value)}
              placeholder='e.g. "Remind me at 4:30pm to stretch", "Meeting with Sam tomorrow 10am", or "Logged 35m yoga"'
              className="h-10 min-w-[240px] flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={!captureInput.trim() || isParsing}
              className="min-h-[40px] rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              {isParsing ? 'Organizing...' : 'Organize with AI'}
            </button>
          </form>

          {captureError && (
            <p className="mt-2.5 text-xs text-red-700" role="alert">
              {captureError}
            </p>
          )}

          {parsedPreview && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50/50 px-4 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-blue-800">
                  <span className="font-semibold uppercase">{parsedPreview.kind}</span>
                  {parsedPreview.dateTimeIso && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {new Date(parsedPreview.dateTimeIso).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </>
                  )}
                  {parsedPreview.durationMinutes > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {parsedPreview.durationMinutes} min
                      </span>
                    </>
                  )}
                </div>
                <div className="mt-0.5 font-semibold text-slate-900">{parsedPreview.title}</div>
                {parsedPreview.notes && (
                  <p className="mt-0.5 text-xs text-slate-600">{parsedPreview.notes}</p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setParsedPreview(null)}
                  className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Discard
                </button>
                <button
                  type="button"
                  onClick={() => void handleApplyCapture()}
                  disabled={isApplyingCapture}
                  className="rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {isApplyingCapture
                    ? 'Saving...'
                    : parsedPreview.kind === 'event' || parsedPreview.kind === 'task'
                      ? 'Review & Add'
                      : 'Save to Workspace'}
                </button>
              </div>
            </div>
          )}
        </section>

        {/* AI Morning Brief */}
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">AI Morning Brief</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Synthesizes your live Gmail queues, Calendar schedule, Tasks, Reminders, and Health pulse.
              </p>
            </div>

            <button
              type="button"
              onClick={handleGenerateBrief}
              disabled={isBriefLoading}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isBriefLoading ? 'Synthesizing...' : brief ? 'Refresh Brief' : 'Generate Morning Brief'}</span>
            </button>
          </div>

          {briefError && (
            <p className="mt-3 text-xs text-red-700" role="alert">
              {briefError}
            </p>
          )}

          {brief && (
            <div className="mt-4 border-t border-slate-200 pt-4 space-y-4">
              <p className="text-base font-medium text-slate-900">{brief.headline}</p>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <div className="lg:col-span-2 space-y-2">
                  <div className="text-xs font-semibold text-slate-500">Top Priorities</div>
                  <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-800">
                    {brief.priorities.map((p, idx) => (
                      <li key={idx}>{p}</li>
                    ))}
                  </ol>
                </div>

                <div className="space-y-3 border-t border-slate-200 pt-3 lg:border-t-0 lg:border-l lg:pl-4 lg:pt-0">
                  <div>
                    <div className="text-xs font-semibold text-slate-500">Follow-Up Alert</div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-700">
                      {brief.followUpAlert}
                    </p>
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-500">Pacing & Wellbeing</div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-700">
                      {brief.pacingTip}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* 4-Card Command Snapshot */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Inbox Queues */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Mail className="h-4 w-4 text-red-600" aria-hidden="true" />
                  <span>Gmail Triage</span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateSection('inbox', 'action')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
                >
                  <span>Open Inbox</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-3 border-b border-slate-200 pb-4 text-center">
                <button
                  type="button"
                  onClick={() => onNavigateSection('inbox', 'action')}
                  className="rounded-lg bg-slate-50 p-2.5 hover:bg-slate-100"
                >
                  <div className="font-mono text-xl font-semibold text-red-700 tabular-nums">
                    {actionThreads.length}
                  </div>
                  <div className="mt-0.5 text-[11px] font-medium text-slate-600">Action</div>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateSection('inbox', 'waiting')}
                  className="rounded-lg bg-slate-50 p-2.5 hover:bg-slate-100"
                >
                  <div className="font-mono text-xl font-semibold text-amber-700 tabular-nums">
                    {waitingThreads.length}
                  </div>
                  <div className="mt-0.5 text-[11px] font-medium text-slate-600">Waiting</div>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateSection('inbox', 'fyi')}
                  className="rounded-lg bg-slate-50 p-2.5 hover:bg-slate-100"
                >
                  <div className="font-mono text-xl font-semibold text-slate-700 tabular-nums">
                    {fyiThreads.length}
                  </div>
                  <div className="mt-0.5 text-[11px] font-medium text-slate-600">FYI</div>
                </button>
              </div>

              <ul className="mt-3 space-y-2 text-xs">
                {actionThreads.slice(0, 3).map((t) => (
                  <li key={t.id} className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-medium text-slate-800">{t.subject}</span>
                    <span className="shrink-0 text-slate-500">{t.senderName}</span>
                  </li>
                ))}
                {actionThreads.length === 0 && (
                  <li className="text-slate-500">Action Needed queue is clear.</li>
                )}
              </ul>
            </div>
          </section>

          {/* Today's Calendar & Alarms */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Calendar className="h-4 w-4 text-amber-600" aria-hidden="true" />
                  <span>Today’s Calendar & Alarms</span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateSection('calendar')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
                >
                  <span>Alarms & Schedule</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-3 flex items-center gap-2 text-xs text-slate-500">
                <Bell className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <span>
                  {preferences.alarmEnabled
                    ? `Alarms active (${preferences.alarmLeadMinutes}m before events)`
                    : 'Alarms muted'}
                </span>
              </div>

              <ul className="mt-3 divide-y divide-slate-100 text-xs">
                {todayEvents.slice(0, 4).map((ev) => (
                  <li key={ev.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="truncate font-medium text-slate-800">{ev.summary}</span>
                    <span className="shrink-0 font-mono text-slate-500 tabular-nums">
                      {ev.isAllDay
                        ? 'All day'
                        : new Date(ev.startMs).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                    </span>
                  </li>
                ))}
                {todayEvents.length === 0 && (
                  <li className="py-4 text-slate-500">No remaining Google Calendar events today.</li>
                )}
              </ul>
            </div>
          </section>

          {/* Tasks & Reminders */}
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <CheckSquare className="h-4 w-4 text-blue-600" aria-hidden="true" />
                <span>Open Tasks & Reminders</span>
              </div>
              <button
                type="button"
                onClick={() => onNavigateSection('tasks')}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
              >
                <span>View All</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <ul className="mt-3 divide-y divide-slate-100 text-xs">
              {activeReminders.slice(0, 2).map((rem) => (
                <li key={rem.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="truncate font-medium text-slate-800">
                    Reminder: {rem.title}
                  </span>
                  <span className="shrink-0 font-mono text-amber-700 tabular-nums">
                    {new Date(rem.dueAtMs).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </li>
              ))}
              {openTasks.slice(0, 3).map((task) => (
                <li key={task.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="truncate text-slate-800">{task.title}</span>
                  <span className="shrink-0 text-slate-500">Google Task</span>
                </li>
              ))}
              {activeReminders.length === 0 && openTasks.length === 0 && (
                <li className="py-4 text-slate-500">No open tasks or reminders right now.</li>
              )}
            </ul>
          </section>

          {/* Health Pulse */}
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Activity className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                <span>Health & Daily Rhythm</span>
              </div>
              <button
                type="button"
                onClick={() => onNavigateSection('health')}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
              >
                <span>Open Tracker</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
              <div className="rounded-lg bg-slate-50 p-3">
                <div className="text-slate-500">Work today</div>
                <div className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
                  {healthLog.workMinutes + Math.floor(workSessionSeconds / 60)}m
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <div className="text-slate-500">Screen time</div>
                <div className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
                  {healthLog.screenMinutes}m
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <div className="text-slate-500">Exercise</div>
                <div className="mt-1 font-mono text-base font-semibold text-emerald-700 tabular-nums">
                  {exerciseMinutes}m
                </div>
              </div>
            </div>

            {cycleSummary && (
              <div className="mt-3 text-xs text-slate-600">
                Cycle Day <span className="font-mono font-medium tabular-nums">{cycleSummary.cycleDay}</span> ·{' '}
                {cycleSummary.phase} phase · Next expected {cycleSummary.nextPeriodDate}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

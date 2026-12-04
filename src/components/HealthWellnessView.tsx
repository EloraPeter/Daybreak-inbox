import { useMemo, useState } from 'react';
import {
  Activity,
  Droplets,
  Monitor,
  Pause,
  Play,
  Plus,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import { generateHealthInsights } from '../lib/aiClient';
import {
  DailyHealthLog,
  ExerciseEntry,
  ExerciseIntensity,
  FlowLevel,
  HealthInsightsResult,
  WorkspacePreferences,
} from '../types/workspace';

interface HealthWellnessViewProps {
  healthLog: DailyHealthLog;
  exercises: ExerciseEntry[];
  preferences: WorkspacePreferences;
  workTimerRunning: boolean;
  workSessionSeconds: number;
  onToggleWorkTimer: () => void;
  onLogWorkSession: () => Promise<void>;
  onUpdateHealthLog: (patch: Partial<Omit<DailyHealthLog, 'userId' | 'dateKey'>>) => Promise<void>;
  onUpdatePreferences: (patch: Partial<Omit<WorkspacePreferences, 'userId'>>) => Promise<void>;
  onAddExercise: (input: {
    activity: string;
    durationMinutes: number;
    intensity: ExerciseIntensity;
    notes: string;
  }) => Promise<void>;
  onRequestDeleteExercise: (entry: ExerciseEntry) => void;
}

const SYMPTOM_OPTIONS = [
  'Clear energy',
  'Fatigue',
  'Cramps',
  'Headache',
  'Bloating',
  'Tender',
  'Focused',
  'Restless',
];

function formatMinutesAsHours(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

function formatTimerClock(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function computeCycleSummary(prefs: WorkspacePreferences): {
  cycleDay: number;
  phase: string;
  nextPeriodDate: string;
} | null {
  if (!prefs.cycleTrackingEnabled || !prefs.lastPeriodStart) return null;
  const start = new Date(`${prefs.lastPeriodStart}T00:00:00`);
  if (Number.isNaN(start.getTime())) return null;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.floor((today.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return null;

  const cycleLen = Math.max(18, prefs.cycleLengthDays || 28);
  const periodLen = Math.max(2, prefs.periodLengthDays || 5);
  const cycleDay = (diffDays % cycleLen) + 1;

  let phase = 'Luteal';
  if (cycleDay <= periodLen) {
    phase = 'Menstrual';
  } else if (cycleDay <= Math.max(periodLen + 1, cycleLen - 16)) {
    phase = 'Follicular';
  } else if (cycleDay <= cycleLen - 12) {
    phase = 'Ovulatory';
  }

  const cyclesCompleted = Math.floor(diffDays / cycleLen);
  const nextStart = new Date(start.getTime() + (cyclesCompleted + 1) * cycleLen * 24 * 60 * 60 * 1000);
  const nextPeriodDate = nextStart.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
  });

  return { cycleDay, phase, nextPeriodDate };
}

export function HealthWellnessView({
  healthLog,
  exercises,
  preferences,
  workTimerRunning,
  workSessionSeconds,
  onToggleWorkTimer,
  onLogWorkSession,
  onUpdateHealthLog,
  onUpdatePreferences,
  onAddExercise,
  onRequestDeleteExercise,
}: HealthWellnessViewProps) {
  const [activity, setActivity] = useState('Brisk Walk');
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [intensity, setIntensity] = useState<ExerciseIntensity>('moderate');
  const [exerciseNotes, setExerciseNotes] = useState('');
  const [isAddingExercise, setIsAddingExercise] = useState(false);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiInsights, setAiInsights] = useState<HealthInsightsResult | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const totalExerciseMinutes = useMemo(
    () => exercises.reduce((sum, item) => sum + item.durationMinutes, 0),
    [exercises]
  );

  const cycleInfo = useMemo(() => computeCycleSummary(preferences), [preferences]);

  const handleExerciseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activity.trim()) return;
    setIsAddingExercise(true);
    try {
      await onAddExercise({
        activity: activity.trim(),
        durationMinutes,
        intensity,
        notes: exerciseNotes.trim(),
      });
      setExerciseNotes('');
    } finally {
      setIsAddingExercise(false);
    }
  };

  const handleToggleSymptom = (symptom: string) => {
    const exists = healthLog.symptoms.includes(symptom);
    const next = exists
      ? healthLog.symptoms.filter((s) => s !== symptom)
      : [...healthLog.symptoms, symptom].slice(0, 8);
    void onUpdateHealthLog({ symptoms: next });
  };

  const handleRunHealthAi = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const result = await generateHealthInsights({
        workMinutes: healthLog.workMinutes + Math.floor(workSessionSeconds / 60),
        workGoalMinutes: preferences.dailyWorkGoalMinutes,
        screenMinutes: healthLog.screenMinutes,
        screenLimitMinutes: preferences.dailyScreenLimitMinutes,
        exerciseMinutes: totalExerciseMinutes,
        exerciseGoalMinutes: preferences.dailyExerciseGoalMinutes,
        waterGlasses: healthLog.waterGlasses,
        cyclePhase: cycleInfo?.phase,
        cycleDay: cycleInfo?.cycleDay,
        symptoms: healthLog.symptoms,
      });
      setAiInsights(result);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate health guidance.');
    } finally {
      setAiLoading(false);
    }
  };

  const workTotalWithLive = healthLog.workMinutes + Math.floor(workSessionSeconds / 60);
  const workPct = Math.min(100, Math.round((workTotalWithLive / preferences.dailyWorkGoalMinutes) * 100));
  const screenPct = Math.min(100, Math.round((healthLog.screenMinutes / preferences.dailyScreenLimitMinutes) * 100));
  const exercisePct = Math.min(100, Math.round((totalExerciseMinutes / preferences.dailyExerciseGoalMinutes) * 100));

  return (
    <div className="h-full overflow-y-auto bg-slate-50 px-5 py-6 sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Top Metrics Strip: Work Time, Screen Time, Exercise, Hydration */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="text-xs font-medium text-slate-500">Work Duration Today</div>
            <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {formatMinutesAsHours(workTotalWithLive)}
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div className="h-full bg-blue-600" style={{ width: `${workPct}%` }} />
            </div>
            <div className="mt-2 text-xs text-slate-500 tabular-nums">
              Goal {formatMinutesAsHours(preferences.dailyWorkGoalMinutes)} · Break every {preferences.breakIntervalMinutes}m
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Screen Time Today</span>
              <Monitor className="h-4 w-4 text-slate-400" aria-hidden="true" />
            </div>
            <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {formatMinutesAsHours(healthLog.screenMinutes)}
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full ${screenPct >= 90 ? 'bg-amber-600' : 'bg-slate-700'}`}
                style={{ width: `${screenPct}%` }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
              <span className="tabular-nums">
                Limit {formatMinutesAsHours(preferences.dailyScreenLimitMinutes)}
              </span>
              <button
                type="button"
                onClick={() =>
                  void onUpdateHealthLog({ screenMinutes: healthLog.screenMinutes + 30 })
                }
                className="font-medium text-blue-700 hover:underline"
              >
                +30m device
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Movement & Exercise</span>
              <Activity className="h-4 w-4 text-emerald-600" aria-hidden="true" />
            </div>
            <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {totalExerciseMinutes} min
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div className="h-full bg-emerald-600" style={{ width: `${exercisePct}%` }} />
            </div>
            <div className="mt-2 text-xs text-slate-500 tabular-nums">
              Goal {preferences.dailyExerciseGoalMinutes} min · {exercises.length}{' '}
              {exercises.length === 1 ? 'session' : 'sessions'}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Hydration</span>
              <Droplets className="h-4 w-4 text-blue-600" aria-hidden="true" />
            </div>
            <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {healthLog.waterGlasses} glasses
            </div>
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  void onUpdateHealthLog({
                    waterGlasses: Math.max(0, healthLog.waterGlasses - 1),
                  })
                }
                className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                -1
              </button>
              <button
                type="button"
                onClick={() =>
                  void onUpdateHealthLog({ waterGlasses: healthLog.waterGlasses + 1 })
                }
                className="h-8 flex-1 rounded-md bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700"
              >
                +1 Glass
              </button>
            </div>
          </div>
        </div>

        {/* Work Session Timer & Screen-Time / Break Controls */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 space-y-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Work Session & Break Timer
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Track active focus time and trigger stand-up break alarms automatically.
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-center">
              <div className="font-mono text-3xl font-semibold tracking-tight text-slate-900 tabular-nums">
                {formatTimerClock(workSessionSeconds)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {workTimerRunning ? 'Session running' : 'Timer paused'}
              </div>

              <div className="mt-4 flex items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={onToggleWorkTimer}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium text-white transition-colors ${
                    workTimerRunning
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-blue-600 hover:bg-blue-700'
                  }`}
                >
                  {workTimerRunning ? (
                    <>
                      <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Start Work</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void onLogWorkSession()}
                  disabled={workSessionSeconds < 60}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <Square className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Save Session</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700">Break alarm interval</label>
                <select
                  value={preferences.breakIntervalMinutes}
                  onChange={(e) =>
                    void onUpdatePreferences({ breakIntervalMinutes: Number(e.target.value) })
                  }
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
                >
                  <option value={30}>Every 30 min</option>
                  <option value={45}>Every 45 min</option>
                  <option value={60}>Every 60 min</option>
                  <option value={90}>Every 90 min</option>
                  <option value={120}>Every 120 min</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700">Daily screen limit</label>
                <select
                  value={preferences.dailyScreenLimitMinutes}
                  onChange={(e) =>
                    void onUpdatePreferences({ dailyScreenLimitMinutes: Number(e.target.value) })
                  }
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
                >
                  <option value={360}>6 hours</option>
                  <option value={480}>8 hours</option>
                  <option value={540}>9 hours</option>
                  <option value={600}>10 hours</option>
                </select>
              </div>
            </div>
          </div>

          {/* Exercise & Movement Log */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 flex flex-col">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Exercise Log</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Log workouts, walks, or stretching sessions for today.
                </p>
              </div>
            </div>

            <form
              onSubmit={handleExerciseSubmit}
              className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-12"
            >
              <input
                type="text"
                required
                value={activity}
                onChange={(e) => setActivity(e.target.value)}
                placeholder="Activity (e.g. Yoga, Run, Walk)"
                className="sm:col-span-5 h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
              <input
                type="number"
                min={1}
                max={600}
                required
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                aria-label="Exercise duration in minutes"
                className="sm:col-span-2 h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none tabular-nums"
              />
              <select
                value={intensity}
                onChange={(e) => setIntensity(e.target.value as ExerciseIntensity)}
                aria-label="Exercise intensity"
                className="sm:col-span-3 h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-800 focus:border-blue-600 focus:bg-white focus:outline-none"
              >
                <option value="light">Light</option>
                <option value="moderate">Moderate</option>
                <option value="vigorous">Vigorous</option>
              </select>
              <button
                type="submit"
                disabled={isAddingExercise}
                className="sm:col-span-2 inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Log</span>
              </button>
              <input
                type="text"
                value={exerciseNotes}
                onChange={(e) => setExerciseNotes(e.target.value)}
                placeholder="Optional notes (distance, how you felt)..."
                className="sm:col-span-12 h-8 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </form>

            <div className="mt-4 flex-1 divide-y divide-slate-200 border-t border-slate-200">
              {exercises.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  No exercise logged yet today.
                </div>
              ) : (
                exercises.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-3 py-3 text-sm"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900">{entry.activity}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono tabular-nums">{entry.durationMinutes} min</span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{entry.intensity}</span>
                        {entry.notes && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{entry.notes}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onRequestDeleteExercise(entry)}
                      aria-label={`Delete ${entry.activity}`}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Optional Cycle & Wellness Tracker (Flo-style) */}
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Cycle & Rhythm Tracker
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Optional private cycle tracking with phase estimation, flow, and symptom notes.
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                void onUpdatePreferences({
                  cycleTrackingEnabled: !preferences.cycleTrackingEnabled,
                })
              }
              className={`min-h-[36px] rounded-lg border px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                preferences.cycleTrackingEnabled
                  ? 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {preferences.cycleTrackingEnabled ? 'Cycle Tracking Enabled' : 'Enable Cycle Tracking'}
            </button>
          </div>

          {preferences.cycleTrackingEnabled && (
            <div className="mt-5 border-t border-slate-200 pt-5 space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Last period start date
                  </label>
                  <input
                    type="date"
                    value={preferences.lastPeriodStart}
                    onChange={(e) =>
                      void onUpdatePreferences({ lastPeriodStart: e.target.value })
                    }
                    className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Cycle length (days)
                  </label>
                  <input
                    type="number"
                    min={18}
                    max={45}
                    value={preferences.cycleLengthDays}
                    onChange={(e) =>
                      void onUpdatePreferences({ cycleLengthDays: Number(e.target.value) })
                    }
                    className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Period length (days)
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={12}
                    value={preferences.periodLengthDays}
                    onChange={(e) =>
                      void onUpdatePreferences({ periodLengthDays: Number(e.target.value) })
                    }
                    className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none tabular-nums"
                  />
                </div>
              </div>

              {cycleInfo && (
                <div className="grid grid-cols-1 gap-4 border-y border-slate-200 py-4 sm:grid-cols-3">
                  <div>
                    <div className="text-xs text-slate-500">Cycle Day</div>
                    <div className="mt-0.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                      Day {cycleInfo.cycleDay} of {preferences.cycleLengthDays}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Estimated Phase</div>
                    <div className="mt-0.5 text-lg font-semibold text-slate-900">
                      {cycleInfo.phase}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Next Expected Period</div>
                    <div className="mt-0.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                      {cycleInfo.nextPeriodDate}
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <div>
                  <div className="text-xs font-medium text-slate-700">Flow Today</div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {(['none', 'spotting', 'light', 'medium', 'heavy'] as FlowLevel[]).map(
                      (lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => void onUpdateHealthLog({ flowLevel: lvl })}
                          className={`rounded-md border px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                            healthLog.flowLevel === lvl
                              ? 'border-slate-900 bg-slate-900 text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {lvl}
                        </button>
                      )
                    )}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-medium text-slate-700">Symptoms & Energy</div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {SYMPTOM_OPTIONS.map((sym) => {
                      const active = healthLog.symptoms.includes(sym);
                      return (
                        <button
                          key={sym}
                          type="button"
                          onClick={() => handleToggleSymptom(sym)}
                          className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                            active
                              ? 'border-blue-600 bg-blue-50 text-blue-700'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {sym}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* AI Health & Pacing Coach */}
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-blue-600" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  AI Work-Rest & Wellbeing Coach
                </h2>
                <p className="text-xs text-slate-500">
                  Personalized pacing recommendations from today’s logged work, screen time,
                  movement, and rhythm.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleRunHealthAi}
              disabled={aiLoading}
              className="min-h-[36px] rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap"
            >
              {aiLoading ? 'Analyzing...' : 'Get Pacing Advice'}
            </button>
          </div>

          {aiError && (
            <p className="mt-3 text-xs text-red-700" role="alert">
              {aiError}
            </p>
          )}

          {aiInsights && (
            <div className="mt-4 border-t border-slate-200 pt-4 space-y-2">
              <p className="text-sm font-medium text-slate-900">{aiInsights.statusLine}</p>
              <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
                {aiInsights.recommendations.map((rec, idx) => (
                  <li key={idx}>{rec}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

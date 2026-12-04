import { useState } from 'react';
import {
  Bell,
  BellOff,
  Calendar,
  ExternalLink,
  MapPin,
  Plus,
  Trash2,
  Video,
  Volume2,
} from 'lucide-react';
import { playAlarmChime, requestDesktopNotificationPermission } from '../lib/alarmAudio';
import { toSafeDocId } from '../lib/firestoreStore';
import {
  CalendarEventItem,
  EventAlarmOverride,
  WorkspacePreferences,
} from '../types/workspace';

interface CalendarAlarmsViewProps {
  events: CalendarEventItem[];
  isLoading: boolean;
  preferences: WorkspacePreferences;
  eventAlarms: Record<string, EventAlarmOverride>;
  onUpdatePreferences: (patch: Partial<Omit<WorkspacePreferences, 'userId'>>) => Promise<void>;
  onUpdateEventAlarm: (eventId: string, override: { leadMinutes: number; muted: boolean }) => Promise<void>;
  onRequestCreateEvent: (params: {
    summary: string;
    startIso: string;
    durationMinutes: number;
    location: string;
    description: string;
  }) => void;
  onRequestDeleteEvent: (event: CalendarEventItem) => void;
}

function formatDayHeading(ms: number): string {
  const date = new Date(ms);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Tomorrow';
  return date.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
}

function formatTimeRange(ev: CalendarEventItem): string {
  if (ev.isAllDay) return 'All day';
  const start = new Date(ev.startMs).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
  const end = new Date(ev.endMs).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${start} – ${end}`;
}

function formatCountdown(startMs: number): string {
  const diffMin = Math.round((startMs - Date.now()) / 60000);
  if (diffMin < -5) return 'Earlier';
  if (diffMin <= 0) return 'Starting now';
  if (diffMin < 60) return `In ${diffMin}m`;
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return mins > 0 ? `In ${hrs}h ${mins}m` : `In ${hrs}h`;
}

export function CalendarAlarmsView({
  events,
  isLoading,
  preferences,
  eventAlarms,
  onUpdatePreferences,
  onUpdateEventAlarm,
  onRequestCreateEvent,
  onRequestDeleteEvent,
}: CalendarAlarmsViewProps) {
  const [showNewForm, setShowNewForm] = useState(false);
  const [summary, setSummary] = useState('');
  const [startDateTime, setStartDateTime] = useState(() => {
    const d = new Date(Date.now() + 60 * 60 * 1000);
    d.setMinutes(0, 0, 0);
    const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
  });
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [notifState, setNotifState] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );

  const groupedEvents = events.reduce<Array<{ heading: string; items: CalendarEventItem[] }>>(
    (acc, ev) => {
      const heading = formatDayHeading(ev.startMs);
      const last = acc[acc.length - 1];
      if (last && last.heading === heading) {
        last.items.push(ev);
      } else {
        acc.push({ heading, items: [ev] });
      }
      return acc;
    },
    []
  );

  const handleEnableNotifications = async () => {
    const res = await requestDesktopNotificationPermission();
    setNotifState(res);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!summary.trim() || !startDateTime) return;
    onRequestCreateEvent({
      summary: summary.trim(),
      startIso: new Date(startDateTime).toISOString(),
      durationMinutes,
      location: location.trim(),
      description: description.trim(),
    });
    setSummary('');
    setLocation('');
    setDescription('');
    setShowNewForm(false);
  };

  return (
    <div className="h-full overflow-y-auto bg-slate-50 px-5 py-6 sm:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Alarm configuration header bar */}
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Calendar Event Alarms
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Live sound & alert banner before Google Calendar meetings while this workspace is open.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  void onUpdatePreferences({ alarmEnabled: !preferences.alarmEnabled })
                }
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  preferences.alarmEnabled
                    ? 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {preferences.alarmEnabled ? (
                  <>
                    <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Alarms Active</span>
                  </>
                ) : (
                  <>
                    <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Alarms Muted</span>
                  </>
                )}
              </button>

              <select
                value={preferences.alarmLeadMinutes}
                onChange={(e) =>
                  void onUpdatePreferences({ alarmLeadMinutes: Number(e.target.value) })
                }
                aria-label="Default alarm lead time"
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
              >
                <option value={0}>Ring at start time</option>
                <option value={5}>Ring 5m before</option>
                <option value={10}>Ring 10m before</option>
                <option value={15}>Ring 15m before</option>
                <option value={30}>Ring 30m before</option>
              </select>

              <button
                type="button"
                onClick={playAlarmChime}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Test Chime</span>
              </button>

              {notifState !== 'granted' && notifState !== 'unsupported' && (
                <button
                  type="button"
                  onClick={handleEnableNotifications}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <span>Enable Browser Alerts</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowNewForm((prev) => !prev)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>New Event</span>
              </button>
            </div>
          </div>

          {showNewForm && (
            <form
              onSubmit={handleCreateSubmit}
              className="mt-5 border-t border-slate-200 pt-5 grid grid-cols-1 gap-3 sm:grid-cols-12"
            >
              <div className="sm:col-span-6">
                <label className="block text-xs font-medium text-slate-700">Event title</label>
                <input
                  type="text"
                  required
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Product review with team"
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block text-xs font-medium text-slate-700">Start time</label>
                <input
                  type="datetime-local"
                  required
                  value={startDateTime}
                  onChange={(e) => setStartDateTime(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">Duration</label>
                <select
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                >
                  <option value={15}>15 min</option>
                  <option value={30}>30 min</option>
                  <option value={45}>45 min</option>
                  <option value={60}>60 min</option>
                  <option value={90}>90 min</option>
                </select>
              </div>

              <div className="sm:col-span-5">
                <label className="block text-xs font-medium text-slate-700">Location (optional)</label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Room or link"
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="sm:col-span-7">
                <label className="block text-xs font-medium text-slate-700">Notes (optional)</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Agenda or context"
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="sm:col-span-12 flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowNewForm(false)}
                  className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[36px] rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                >
                  Review & Add to Calendar
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Upcoming 7 days schedule */}
        {isLoading ? (
          <div className="space-y-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="h-20 animate-pulse rounded-xl border border-slate-200 bg-white"
              />
            ))}
          </div>
        ) : groupedEvents.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
            <Calendar className="mx-auto h-6 w-6 text-slate-400" aria-hidden="true" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900">
              No upcoming events in the next 7 days
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Your primary Google Calendar is open. Create a new event above when needed.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {groupedEvents.map((group) => (
              <div key={group.heading} className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="border-b border-slate-200 bg-slate-50/70 px-5 py-2.5 text-xs font-semibold text-slate-700">
                  {group.heading}
                </div>
                <ul className="divide-y divide-slate-200">
                  {group.items.map((ev) => {
                    const safeId = toSafeDocId(ev.id);
                    const override = eventAlarms[safeId];
                    const effectiveMuted = override?.muted ?? false;
                    const effectiveLead = override?.leadMinutes ?? preferences.alarmLeadMinutes;
                    const isPast = ev.endMs < Date.now();

                    return (
                      <li
                        key={ev.id}
                        className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-2.5">
                            <span className="font-mono text-xs font-medium text-slate-700 tabular-nums">
                              {formatTimeRange(ev)}
                            </span>
                            {!ev.isAllDay && !isPast && (
                              <span className="font-mono text-xs font-medium text-blue-700 tabular-nums">
                                {formatCountdown(ev.startMs)}
                              </span>
                            )}
                          </div>

                          <div className="mt-1 truncate text-sm font-semibold text-slate-900">
                            {ev.summary}
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                            {ev.location && (
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                                <span className="truncate max-w-[240px]">{ev.location}</span>
                              </span>
                            )}
                            {ev.attendeesCount > 0 && (
                              <span className="tabular-nums">
                                {ev.attendeesCount} attendees
                              </span>
                            )}
                            {ev.meetLink && (
                              <a
                                href={ev.meetLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline"
                              >
                                <Video className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Join video</span>
                              </a>
                            )}
                            {ev.htmlLink && (
                              <a
                                href={ev.htmlLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 hover:underline"
                              >
                                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                <span>Open in Calendar</span>
                              </a>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {!ev.isAllDay && !isPast && (
                            <>
                              <select
                                value={effectiveLead}
                                onChange={(e) =>
                                  void onUpdateEventAlarm(ev.id, {
                                    leadMinutes: Number(e.target.value),
                                    muted: effectiveMuted,
                                  })
                                }
                                aria-label={`Alarm lead time for ${ev.summary}`}
                                className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700 focus:border-blue-600 focus:outline-none"
                              >
                                <option value={0}>At start</option>
                                <option value={5}>5m prior</option>
                                <option value={10}>10m prior</option>
                                <option value={15}>15m prior</option>
                                <option value={30}>30m prior</option>
                              </select>

                              <button
                                type="button"
                                onClick={() =>
                                  void onUpdateEventAlarm(ev.id, {
                                    leadMinutes: effectiveLead,
                                    muted: !effectiveMuted,
                                  })
                                }
                                title={effectiveMuted ? 'Enable alarm for event' : 'Mute alarm for event'}
                                aria-label={effectiveMuted ? 'Enable alarm for event' : 'Mute alarm for event'}
                                className={`flex h-8 w-8 items-center justify-center rounded-md border transition-colors ${
                                  effectiveMuted
                                    ? 'border-slate-200 bg-slate-50 text-slate-400'
                                    : 'border-blue-200 bg-blue-50 text-blue-700'
                                }`}
                              >
                                {effectiveMuted ? (
                                  <BellOff className="h-3.5 w-3.5" />
                                ) : (
                                  <Bell className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() => onRequestDeleteEvent(ev)}
                            title="Delete calendar event"
                            aria-label={`Delete ${ev.summary}`}
                            className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-400 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

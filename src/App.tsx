import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Activity,
  Bell,
  Calendar,
  CheckCircle2,
  CheckSquare,
  Clock,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Newspaper,
  RefreshCw,
  X,
} from 'lucide-react';
import { CalendarAlarmsView } from './components/CalendarAlarmsView';
import { ConfirmActionModal } from './components/ConfirmActionModal';
import { HealthWellnessView } from './components/HealthWellnessView';
import { NotesView } from './components/NotesView';
import { OverviewPanel } from './components/OverviewPanel';
import { SignInView } from './components/SignInView';
import { TasksRemindersView } from './components/TasksRemindersView';
import { ThreadDetailPane } from './components/ThreadDetailPane';
import { ThreadListPane } from './components/ThreadListPane';
import { playAlarmChime, triggerDesktopNotification } from './lib/alarmAudio';
import {
  createCalendarEvent,
  deleteCalendarEvent,
  fetchUpcomingEvents,
} from './lib/calendarClient';
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './lib/firebaseAuth';
import {
  addExerciseEntry,
  createNote,
  createReminder,
  defaultDailyHealthLog,
  defaultPreferences,
  deleteExerciseEntry,
  deleteNote,
  deleteReminder,
  getTodayDateKey,
  saveDailyHealthLog,
  saveEventAlarmOverride,
  saveWorkspacePreferences,
  subscribeDailyHealthLog,
  subscribeEventAlarms,
  subscribeExercisesForDate,
  subscribeNotes,
  subscribePreferences,
  subscribeReminders,
  toSafeDocId,
  updateNote,
  updateReminder,
} from './lib/firestoreStore';
import { getBucketMeta } from './lib/formatters';
import {
  archiveThreads,
  fetchThreadDetail,
  fetchTriageThreads,
  fetchUserProfile,
  GmailAuthError,
  markThreadsReadState,
  sendThreadReply,
  setThreadStarred,
} from './lib/gmailClient';
import {
  createGoogleTask,
  deleteGoogleTask,
  fetchTaskLists,
  fetchTasksForList,
  toggleGoogleTaskStatus,
} from './lib/tasksClient';
import {
  GmailThreadDetail,
  GmailThreadSummary,
  PendingConfirmation,
  SortOrder,
  TimeWindow,
  TriageBucket,
} from './types/gmail';
import {
  ActiveAlarm,
  CalendarEventItem,
  DailyHealthLog,
  EventAlarmOverride,
  ExerciseEntry,
  GoogleTaskItem,
  GoogleTaskList,
  NoteCategory,
  ParsedCaptureResult,
  ReminderRepeat,
  WorkspaceNote,
  WorkspacePreferences,
  WorkspaceReminder,
  WorkspaceSection,
} from './types/workspace';

export default function App() {
  const [needsAuth, setNeedsAuth] = useState<boolean>(true);
  const [hasExpiredSession, setHasExpiredSession] = useState<boolean>(false);
  const [user, setUser] = useState<User | null>(null);
  const [gmailAddress, setGmailAddress] = useState<string>('');
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<WorkspaceSection>('overview');
  const [threads, setThreads] = useState<GmailThreadSummary[]>([]);
  const [bucketOverrides, setBucketOverrides] = useState<Record<string, TriageBucket>>({});
  const [activeBucket, setActiveBucket] = useState<TriageBucket>('action');
  const [timeWindow, setTimeWindow] = useState<TimeWindow>('14d');
  const [sortOrder, setSortOrder] = useState<SortOrder>('priority');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [mobileShowDetail, setMobileShowDetail] = useState<boolean>(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState<boolean>(false);

  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [isLoadingWorkspace, setIsLoadingWorkspace] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [disabledApis, setDisabledApis] = useState<Array<{ label: string; url: string }>>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [clearedThisSession, setClearedThisSession] = useState<number>(0);

  const [detailCache, setDetailCache] = useState<Record<string, GmailThreadDetail>>({});
  const [isLoadingDetail, setIsLoadingDetail] = useState<boolean>(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Google Calendar & Google Tasks state
  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [isLoadingEvents, setIsLoadingEvents] = useState<boolean>(false);
  const [taskLists, setTaskLists] = useState<GoogleTaskList[]>([]);
  const [selectedTaskListId, setSelectedTaskListId] = useState<string>('');
  const [tasks, setTasks] = useState<GoogleTaskItem[]>([]);
  const [isLoadingTasks, setIsLoadingTasks] = useState<boolean>(false);

  // Firestore persisted state
  const todayKey = useMemo(() => getTodayDateKey(), []);
  const [preferences, setPreferences] = useState<WorkspacePreferences>(() =>
    defaultPreferences('')
  );
  const [notes, setNotes] = useState<WorkspaceNote[]>([]);
  const [reminders, setReminders] = useState<WorkspaceReminder[]>([]);
  const [healthLog, setHealthLog] = useState<DailyHealthLog>(() =>
    defaultDailyHealthLog('', todayKey)
  );
  const [exercises, setExercises] = useState<ExerciseEntry[]>([]);
  const [eventAlarms, setEventAlarms] = useState<Record<string, EventAlarmOverride>>({});

  // Live alarms & work timer
  const [activeAlarm, setActiveAlarm] = useState<ActiveAlarm | null>(null);
  const [firedAlarmKeys, setFiredAlarmKeys] = useState<Record<string, number>>({});
  const [workTimerRunning, setWorkTimerRunning] = useState<boolean>(false);
  const [workSessionSeconds, setWorkSessionSeconds] = useState<number>(0);

  const [pendingConfirmation, setPendingConfirmation] = useState<PendingConfirmation | null>(null);
  const [isConfirmSubmitting, setIsConfirmSubmitting] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const replyTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const handleAuthExpired = useCallback((message?: string) => {
    clearAccessToken();
    setAccessToken(null);
    setNeedsAuth(true);
    setHasExpiredSession(true);
    if (message) {
      setAuthError(message);
    }
  }, []);

  const syncGoogleWorkspace = useCallback(
    async (token: string, email: string, windowRange: TimeWindow, listIdHint?: string) => {
      setIsLoadingWorkspace(true);
      setIsLoadingEvents(true);
      setIsLoadingTasks(true);
      setLoadError(null);
      setDisabledApis([]);

      const foundDisabled: Array<{ label: string; url: string }> = [];
      const nonApiErrors: string[] = [];

      const recordApiError = (fallbackLabel: string, reason: unknown) => {
        const msg = reason instanceof Error ? reason.message : String(reason ?? '');
        const urlMatch = msg.match(/https:\/\/console\.developers\.google\.com\/apis\/api\/[^\s)]+/);
        if (urlMatch) {
          let label = fallbackLabel;
          if (urlMatch[0].includes('gmail.googleapis.com')) label = 'Gmail API';
          else if (urlMatch[0].includes('calendar')) label = 'Google Calendar API';
          else if (urlMatch[0].includes('tasks.googleapis.com')) label = 'Google Tasks API';

          if (!foundDisabled.some((d) => d.url === urlMatch[0])) {
            foundDisabled.push({ label, url: urlMatch[0] });
          }
        } else if (msg) {
          nonApiErrors.push(msg);
        }
      };

      try {
        const [threadsResult, eventsResult, listsResult] = await Promise.allSettled([
          fetchTriageThreads(token, email, windowRange),
          fetchUpcomingEvents(token, 7),
          fetchTaskLists(token),
        ]);

        // Surface auth expiry immediately if any Google API returned 401
        for (const res of [threadsResult, eventsResult, listsResult]) {
          if (res.status === 'rejected' && res.reason instanceof GmailAuthError) {
            handleAuthExpired(res.reason.message);
            return;
          }
        }

        if (threadsResult.status === 'fulfilled') {
          setThreads(threadsResult.value);
        } else {
          recordApiError('Gmail API', threadsResult.reason);
        }

        if (eventsResult.status === 'fulfilled') {
          setEvents(eventsResult.value);
        } else {
          recordApiError('Google Calendar API', eventsResult.reason);
        }

        if (listsResult.status === 'fulfilled') {
          const lists = listsResult.value;
          setTaskLists(lists);
          const targetListId =
            (listIdHint && lists.some((l) => l.id === listIdHint) ? listIdHint : lists[0]?.id) ?? '';
          setSelectedTaskListId(targetListId);
          if (targetListId) {
            try {
              const loadedTasks = await fetchTasksForList(token, targetListId);
              setTasks(loadedTasks);
            } catch (taskErr) {
              recordApiError('Google Tasks API', taskErr);
            }
          } else {
            setTasks([]);
          }
        } else {
          recordApiError('Google Tasks API', listsResult.reason);
        }

        if (foundDisabled.length > 0) {
          setDisabledApis(foundDisabled);
        }
        if (nonApiErrors.length > 0) {
          setLoadError(nonApiErrors[0]);
        }

        setLastSyncedAt(Date.now());
        setCheckedIds(new Set());
      } catch (err) {
        if (err instanceof GmailAuthError) {
          handleAuthExpired(err.message);
        } else {
          recordApiError('Google Workspace API', err);
          if (foundDisabled.length > 0) {
            setDisabledApis(foundDisabled);
          } else {
            setLoadError(err instanceof Error ? err.message : 'Unable to sync Google Workspace.');
          }
        }
      } finally {
        setIsLoadingWorkspace(false);
        setIsLoadingEvents(false);
        setIsLoadingTasks(false);
      }
    },
    [handleAuthExpired]
  );

  useEffect(() => {
    const unsubscribe = initAuth(
      (authedUser, token) => {
        setUser(authedUser);
        setAccessToken(token);
        setNeedsAuth(false);
        setHasExpiredSession(false);
        setAuthError(null);
      },
      (existingUser) => {
        setUser(existingUser);
        setAccessToken(null);
        setNeedsAuth(true);
        setHasExpiredSession(Boolean(existingUser));
      }
    );
    return () => unsubscribe();
  }, []);

  // Bootstrap Google Workspace once signed in
  useEffect(() => {
    if (!accessToken || needsAuth) return;
    let cancelled = false;

    const bootstrap = async () => {
      try {
        const profile = await fetchUserProfile(accessToken);
        if (cancelled) return;
        const resolvedEmail = profile.emailAddress || user?.email || '';
        setGmailAddress(resolvedEmail);
        await syncGoogleWorkspace(accessToken, resolvedEmail, timeWindow, selectedTaskListId);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof GmailAuthError) {
          handleAuthExpired(err.message);
        } else {
          const fallbackEmail = user?.email || '';
          setGmailAddress(fallbackEmail);
          await syncGoogleWorkspace(accessToken, fallbackEmail, timeWindow, selectedTaskListId);
        }
      }
    };

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [accessToken, needsAuth, timeWindow, user?.email, syncGoogleWorkspace, handleAuthExpired]);

  // Firestore real-time subscriptions when authenticated
  useEffect(() => {
    if (!user?.uid || needsAuth) return;
    const uid = user.uid;

    const unsubs = [
      subscribePreferences(uid, setPreferences),
      subscribeNotes(uid, setNotes),
      subscribeReminders(uid, setReminders),
      subscribeDailyHealthLog(uid, todayKey, setHealthLog),
      subscribeExercisesForDate(uid, todayKey, setExercises),
      subscribeEventAlarms(uid, setEventAlarms),
    ];

    return () => {
      unsubs.forEach((unsub) => unsub());
    };
  }, [user?.uid, needsAuth, todayKey]);

  // Work session stopwatch + break alarm trigger
  useEffect(() => {
    if (!workTimerRunning) return;
    const interval = window.setInterval(() => {
      setWorkSessionSeconds((prev) => {
        const next = prev + 1;
        const breakPeriodSec = Math.max(15, preferences.breakIntervalMinutes) * 60;
        if (next > 0 && next % breakPeriodSec === 0) {
          playAlarmChime();
          triggerDesktopNotification(
            'Break Reminder',
            `You have worked ${preferences.breakIntervalMinutes} minutes continuously. Stretch and hydrate.`
          );
          setActiveAlarm({
            id: `break-${Date.now()}`,
            source: 'break',
            title: 'Time for a 5-minute break',
            subtitle: `You reached ${preferences.breakIntervalMinutes} minutes of focused work.`,
            triggerAtMs: Date.now(),
          });
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [workTimerRunning, preferences.breakIntervalMinutes]);

  // Active workspace screen-time accumulator (adds 5m per 5m active visibility)
  useEffect(() => {
    if (!user?.uid || needsAuth) return;
    const uid = user.uid;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void saveDailyHealthLog(uid, todayKey, {
          screenMinutes: healthLog.screenMinutes + 5,
        });
      }
    }, 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [user?.uid, needsAuth, todayKey, healthLog.screenMinutes]);

  // Live Calendar & Reminder Alarm Scheduler (checks every 10 seconds)
  useEffect(() => {
    if (needsAuth) return;

    const evaluateAlarms = () => {
      const now = Date.now();

      // 1. Google Calendar event alarms
      if (preferences.alarmEnabled) {
        for (const ev of events) {
          if (ev.isAllDay) continue;
          const safeId = toSafeDocId(ev.id);
          const override = eventAlarms[safeId];
          if (override?.muted) continue;

          const leadMin = override?.leadMinutes ?? preferences.alarmLeadMinutes;
          const triggerAtMs = ev.startMs - leadMin * 60 * 1000;
          const alarmKey = `cal-${ev.id}-${triggerAtMs}`;
          const snoozedUntil = firedAlarmKeys[alarmKey];

          if (snoozedUntil && now < snoozedUntil) continue;
          if (snoozedUntil === -1) continue; // dismissed

          if (now >= triggerAtMs && now <= ev.endMs) {
            setFiredAlarmKeys((prev) => ({ ...prev, [alarmKey]: -1 }));
            playAlarmChime();
            const startLabel = new Date(ev.startMs).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            });
            triggerDesktopNotification(
              `Upcoming Event: ${ev.summary}`,
              `Starts at ${startLabel}`
            );
            setActiveAlarm({
              id: alarmKey,
              source: 'calendar',
              title: ev.summary,
              subtitle: `Calendar event at ${startLabel}${ev.location ? ` · ${ev.location}` : ''}`,
              triggerAtMs,
              meetLink: ev.meetLink,
            });
            return;
          }
        }
      }

      // 2. Personal Reminders
      for (const rem of reminders) {
        if (rem.completed || !rem.alarmEnabled) continue;
        const alarmKey = `rem-${rem.id}-${rem.dueAtMs}`;
        const snoozedUntil = firedAlarmKeys[alarmKey];
        if (snoozedUntil && now < snoozedUntil) continue;
        if (snoozedUntil === -1) continue;

        if (now >= rem.dueAtMs && now - rem.dueAtMs <= 60 * 60 * 1000) {
          setFiredAlarmKeys((prev) => ({ ...prev, [alarmKey]: -1 }));
          playAlarmChime();
          triggerDesktopNotification('Reminder Due', rem.title);
          setActiveAlarm({
            id: alarmKey,
            source: 'reminder',
            title: rem.title,
            subtitle: `Scheduled reminder (${new Date(rem.dueAtMs).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })})`,
            triggerAtMs: rem.dueAtMs,
          });
          return;
        }
      }
    };

    evaluateAlarms();
    const timer = window.setInterval(evaluateAlarms, 10 * 1000);
    return () => window.clearInterval(timer);
  }, [needsAuth, preferences.alarmEnabled, preferences.alarmLeadMinutes, events, eventAlarms, reminders, firedAlarmKeys]);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthError(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setAccessToken(result.accessToken);
      setNeedsAuth(false);
      setHasExpiredSession(false);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    setAccessToken(null);
    setUser(null);
    setGmailAddress('');
    setThreads([]);
    setEvents([]);
    setTasks([]);
    setDetailCache({});
    setSelectedThreadId(null);
    setCheckedIds(new Set());
    setHasExpiredSession(false);
    setNeedsAuth(true);
  };

  const handleSelectTaskList = async (listId: string) => {
    setSelectedTaskListId(listId);
    if (!accessToken) return;
    setIsLoadingTasks(true);
    try {
      const loaded = await fetchTasksForList(accessToken, listId);
      setTasks(loaded);
    } catch (err) {
      if (err instanceof GmailAuthError) {
        handleAuthExpired(err.message);
      } else {
        setLoadError(err instanceof Error ? err.message : 'Unable to load task list.');
      }
    } finally {
      setIsLoadingTasks(false);
    }
  };

  // Apply manual bucket overrides on top of classified threads
  const effectiveThreads = useMemo(() => {
    return threads.map((t) => {
      const override = bucketOverrides[t.id];
      if (!override || override === t.bucket) return t;
      return {
        ...t,
        bucket: override,
        classificationReason: `Moved manually to ${getBucketMeta(override).label}`,
      };
    });
  }, [threads, bucketOverrides]);

  const bucketCounts = useMemo(() => {
    const counts: Record<TriageBucket, { total: number; unread: number }> = {
      action: { total: 0, unread: 0 },
      waiting: { total: 0, unread: 0 },
      fyi: { total: 0, unread: 0 },
    };
    for (const t of effectiveThreads) {
      counts[t.bucket].total += 1;
      if (t.isUnread) counts[t.bucket].unread += 1;
    }
    return counts;
  }, [effectiveThreads]);

  const visibleThreads = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const filtered = effectiveThreads.filter((t) => {
      if (t.bucket !== activeBucket) return false;
      if (!query) return true;
      return (
        t.subject.toLowerCase().includes(query) ||
        t.senderName.toLowerCase().includes(query) ||
        t.senderEmail.toLowerCase().includes(query) ||
        t.snippet.toLowerCase().includes(query)
      );
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (sortOrder === 'newest') return b.latestDateMs - a.latestDateMs;
      if (sortOrder === 'oldest') return a.latestDateMs - b.latestDateMs;

      if (activeBucket === 'action') {
        const scoreA =
          (a.isUnread ? 4 : 0) +
          (a.isStarred ? 3 : 0) +
          (a.hasQuestionOrRequest ? 2 : 0) +
          (a.isImportant ? 1 : 0);
        const scoreB =
          (b.isUnread ? 4 : 0) +
          (b.isStarred ? 3 : 0) +
          (b.hasQuestionOrRequest ? 2 : 0) +
          (b.isImportant ? 1 : 0);
        if (scoreB !== scoreA) return scoreB - scoreA;
        return b.latestDateMs - a.latestDateMs;
      }

      if (activeBucket === 'waiting') {
        if (b.waitingDays !== a.waitingDays) return b.waitingDays - a.waitingDays;
        return a.latestDateMs - b.latestDateMs;
      }

      if (a.isUnread !== b.isUnread) return a.isUnread ? -1 : 1;
      return b.latestDateMs - a.latestDateMs;
    });

    return sorted;
  }, [effectiveThreads, activeBucket, searchQuery, sortOrder]);

  const selectedThread = useMemo(() => {
    if (!selectedThreadId) return null;
    return effectiveThreads.find((t) => t.id === selectedThreadId) ?? null;
  }, [effectiveThreads, selectedThreadId]);

  useEffect(() => {
    if (visibleThreads.length === 0) {
      setSelectedThreadId(null);
      return;
    }
    const stillVisible = visibleThreads.some((t) => t.id === selectedThreadId);
    if (!stillVisible) {
      setSelectedThreadId(visibleThreads[0].id);
    }
  }, [visibleThreads, selectedThreadId]);

  useEffect(() => {
    if (activeSection !== 'inbox' || !selectedThreadId || !accessToken || needsAuth) return;
    if (detailCache[selectedThreadId]) {
      setDetailError(null);
      return;
    }

    let cancelled = false;
    setIsLoadingDetail(true);
    setDetailError(null);

    fetchThreadDetail(accessToken, selectedThreadId, gmailAddress || user?.email || '')
      .then((detail) => {
        if (cancelled) return;
        setDetailCache((prev) => ({ ...prev, [selectedThreadId]: detail }));
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof GmailAuthError) {
          handleAuthExpired(err.message);
        } else {
          setDetailError(err instanceof Error ? err.message : 'Unable to load thread messages.');
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingDetail(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    activeSection,
    selectedThreadId,
    accessToken,
    needsAuth,
    detailCache,
    gmailAddress,
    user?.email,
    handleAuthExpired,
  ]);

  const handleSelectBucket = (bucket: TriageBucket) => {
    setActiveSection('inbox');
    setActiveBucket(bucket);
    setCheckedIds(new Set());
    setMobileShowDetail(false);
    setMobileSidebarOpen(false);
  };

  const handleNavigateSection = (section: WorkspaceSection, bucket?: TriageBucket) => {
    setActiveSection(section);
    if (bucket) setActiveBucket(bucket);
    setMobileShowDetail(false);
    setMobileSidebarOpen(false);
  };

  const handleToggleCheck = (threadId: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(threadId)) next.delete(threadId);
      else next.add(threadId);
      return next;
    });
  };

  const handleToggleCheckAll = () => {
    const allChecked =
      visibleThreads.length > 0 && visibleThreads.every((t) => checkedIds.has(t.id));
    if (allChecked) {
      setCheckedIds(new Set());
    } else {
      setCheckedIds(new Set(visibleThreads.map((t) => t.id)));
    }
  };

  const handleMoveBucket = (threadId: string, targetBucket: TriageBucket) => {
    setBucketOverrides((prev) => ({ ...prev, [threadId]: targetBucket }));
    showToast(`Moved thread to ${getBucketMeta(targetBucket).label}`);
  };

  // --- Confirmed Google Workspace & Destructive Mutations ---
  const requestArchive = (targets: GmailThreadSummary[]) => {
    const inboxTargets = targets.filter((t) => t.isInInbox);
    if (inboxTargets.length === 0) return;

    const count = inboxTargets.length;
    setPendingConfirmation({
      id: `archive-${Date.now()}`,
      title: count === 1 ? 'Archive thread from Inbox?' : `Archive ${count} threads from Inbox?`,
      description:
        'Archiving removes the INBOX label in Gmail while keeping threads searchable in All Mail.',
      confirmLabel: count === 1 ? 'Archive Thread' : `Archive ${count} Threads`,
      variant: 'danger',
      affectedItems: inboxTargets.map((t) => ({
        id: t.id,
        title: t.subject,
        subtitle: t.senderName,
      })),
      onConfirm: async () => {
        const token = getAccessToken();
        if (!token) {
          handleAuthExpired();
          return;
        }
        const targetIds = inboxTargets.map((t) => t.id);
        await archiveThreads(token, targetIds);
        const archivedSet = new Set(targetIds);
        setThreads((prev) =>
          prev
            .map((t) => (archivedSet.has(t.id) ? { ...t, isInInbox: false } : t))
            .filter((t) => !archivedSet.has(t.id) || t.bucket === 'waiting')
        );
        setCheckedIds((prev) => {
          const next = new Set(prev);
          targetIds.forEach((id) => next.delete(id));
          return next;
        });
        setClearedThisSession((c) => c + count);
        setMobileShowDetail(false);
        showToast(
          count === 1 ? 'Thread archived from Gmail Inbox.' : `${count} threads archived.`
        );
      },
    });
  };

  const requestMarkRead = (targets: GmailThreadSummary[], markRead: boolean) => {
    if (targets.length === 0) return;
    const count = targets.length;
    setPendingConfirmation({
      id: `mark-read-${Date.now()}`,
      title:
        count === 1
          ? markRead
            ? 'Mark thread as read?'
            : 'Mark thread as unread?'
          : markRead
            ? `Mark ${count} threads as read?`
            : `Mark ${count} threads as unread?`,
      description: markRead
        ? 'Removes the UNREAD label in Gmail for the selected thread(s).'
        : 'Restores the UNREAD label in Gmail for the selected thread(s).',
      confirmLabel: markRead ? 'Mark as Read' : 'Mark as Unread',
      variant: 'primary',
      affectedItems: targets.map((t) => ({
        id: t.id,
        title: t.subject,
        subtitle: t.senderName,
      })),
      onConfirm: async () => {
        const token = getAccessToken();
        if (!token) {
          handleAuthExpired();
          return;
        }
        const targetIds = targets.map((t) => t.id);
        await markThreadsReadState(token, targetIds, markRead);
        const targetSet = new Set(targetIds);
        setThreads((prev) =>
          prev.map((t) => (targetSet.has(t.id) ? { ...t, isUnread: !markRead } : t))
        );
        setCheckedIds((prev) => {
          const next = new Set(prev);
          targetIds.forEach((id) => next.delete(id));
          return next;
        });
        showToast(markRead ? 'Marked as read.' : 'Marked as unread.');
      },
    });
  };

  const requestToggleStar = (target: GmailThreadSummary) => {
    const nextStarred = !target.isStarred;
    setPendingConfirmation({
      id: `star-${Date.now()}`,
      title: nextStarred ? 'Star this thread in Gmail?' : 'Remove star from this thread?',
      description: nextStarred
        ? 'Adds the STARRED label to this thread in Gmail.'
        : 'Removes the STARRED label from this thread in Gmail.',
      confirmLabel: nextStarred ? 'Add Star' : 'Remove Star',
      variant: 'primary',
      affectedItems: [{ id: target.id, title: target.subject, subtitle: target.senderName }],
      onConfirm: async () => {
        const token = getAccessToken();
        if (!token) {
          handleAuthExpired();
          return;
        }
        await setThreadStarred(token, target.id, nextStarred);
        setThreads((prev) =>
          prev.map((t) => (t.id === target.id ? { ...t, isStarred: nextStarred } : t))
        );
        showToast(nextStarred ? 'Thread starred in Gmail.' : 'Star removed.');
      },
    });
  };

  const requestSendReply = (params: {
    thread: GmailThreadSummary;
    to: string;
    subject: string;
    body: string;
    inReplyTo?: string;
    references?: string;
  }) => {
    const replySubject = /^re:/i.test(params.subject.trim())
      ? params.subject.trim()
      : `Re: ${params.subject.trim()}`;

    setPendingConfirmation({
      id: `reply-${Date.now()}`,
      title: 'Send reply via Gmail?',
      description: 'Confirm the recipient and message below before sending this email.',
      confirmLabel: 'Send Email',
      variant: 'primary',
      replyPreview: {
        to: params.to,
        subject: replySubject,
        body: params.body,
      },
      onConfirm: async () => {
        const token = getAccessToken();
        if (!token) {
          handleAuthExpired();
          return;
        }
        await sendThreadReply(token, {
          threadId: params.thread.id,
          to: params.to,
          subject: params.subject,
          body: params.body,
          inReplyTo: params.inReplyTo,
          references: params.references,
        });

        setThreads((prev) =>
          prev.map((t) =>
            t.id === params.thread.id
              ? {
                  ...t,
                  lastMessageFromMe: true,
                  isUnread: false,
                  waitingDays: 0,
                  latestDateMs: Date.now(),
                  messageCount: t.messageCount + 1,
                  bucket: 'waiting',
                  classificationReason: `You sent the last reply to ${t.senderName} today`,
                  snippet: params.body.slice(0, 140),
                }
              : t
          )
        );
        setBucketOverrides((prev) => {
          const next = { ...prev };
          delete next[params.thread.id];
          return next;
        });
        setDetailCache((prev) => {
          const next = { ...prev };
          delete next[params.thread.id];
          return next;
        });
        setClearedThisSession((c) => c + 1);
        showToast(`Reply sent to ${params.to}.`);
      },
    });
  };

  const requestCreateEvent = (params: {
    summary: string;
    startIso: string;
    durationMinutes: number;
    location: string;
    description: string;
  }) => {
    setPendingConfirmation({
      id: `create-ev-${Date.now()}`,
      title: 'Add event to Google Calendar?',
      description: `Creates "${params.summary}" on your primary Google Calendar for ${new Date(
        params.startIso
      ).toLocaleString([], {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })} (${params.durationMinutes} min).`,
      confirmLabel: 'Create Event',
      variant: 'primary',
      affectedItems: [
        {
          id: 'new-event',
          title: params.summary,
          subtitle: params.location || 'Primary Calendar',
        },
      ],
      onConfirm: async () => {
        const token = getAccessToken();
        if (!token) {
          handleAuthExpired();
          return;
        }
        const created = await createCalendarEvent(token, params);
        setEvents((prev) => [...prev, created].sort((a, b) => a.startMs - b.startMs));
        showToast(`Added "${created.summary}" to Google Calendar.`);
      },
    });
  };

  const requestDeleteEvent = (ev: CalendarEventItem) => {
    setPendingConfirmation({
      id: `del-ev-${Date.now()}`,
      title: 'Delete event from Google Calendar?',
      description: 'This permanently removes the event from your primary Google Calendar.',
      confirmLabel: 'Delete Event',
      variant: 'danger',
      affectedItems: [
        {
          id: ev.id,
          title: ev.summary,
          subtitle: new Date(ev.startMs).toLocaleString([], {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
      ],
      onConfirm: async () => {
        const token = getAccessToken();
        if (!token) {
          handleAuthExpired();
          return;
        }
        await deleteCalendarEvent(token, ev.id);
        setEvents((prev) => prev.filter((item) => item.id !== ev.id));
        showToast('Calendar event deleted.');
      },
    });
  };

  const requestCreateTask = (params: { title: string; notes: string; dueIso: string }) => {
    const listId = selectedTaskListId || taskLists[0]?.id;
    if (!listId) return;
    setPendingConfirmation({
      id: `create-task-${Date.now()}`,
      title: 'Add task to Google Tasks?',
      description: `Creates "${params.title}" in your Google Tasks list.`,
      confirmLabel: 'Create Task',
      variant: 'primary',
      affectedItems: [
        {
          id: 'new-task',
          title: params.title,
          subtitle: params.notes || 'Google Tasks',
        },
      ],
      onConfirm: async () => {
        const token = getAccessToken();
        if (!token) {
          handleAuthExpired();
          return;
        }
        const created = await createGoogleTask(token, listId, params);
        setTasks((prev) => [created, ...prev]);
        showToast('Task added to Google Tasks.');
      },
    });
  };

  const requestToggleTask = (task: GoogleTaskItem) => {
    const nextCompleted = !task.completed;
    setPendingConfirmation({
      id: `toggle-task-${Date.now()}`,
      title: nextCompleted ? 'Mark Google Task complete?' : 'Reopen Google Task?',
      description: nextCompleted
        ? 'Updates this task status to completed in Google Tasks.'
        : 'Moves this task back to active in Google Tasks.',
      confirmLabel: nextCompleted ? 'Complete Task' : 'Reopen Task',
      variant: 'primary',
      affectedItems: [{ id: task.id, title: task.title }],
      onConfirm: async () => {
        const token = getAccessToken();
        if (!token) {
          handleAuthExpired();
          return;
        }
        await toggleGoogleTaskStatus(token, task.taskListId, task.id, nextCompleted);
        setTasks((prev) =>
          prev.map((t) => (t.id === task.id ? { ...t, completed: nextCompleted } : t))
        );
        showToast(nextCompleted ? 'Task completed.' : 'Task reopened.');
      },
    });
  };

  const requestDeleteTask = (task: GoogleTaskItem) => {
    setPendingConfirmation({
      id: `del-task-${Date.now()}`,
      title: 'Delete Google Task?',
      description: 'This removes the task from your Google Tasks list.',
      confirmLabel: 'Delete Task',
      variant: 'danger',
      affectedItems: [{ id: task.id, title: task.title }],
      onConfirm: async () => {
        const token = getAccessToken();
        if (!token) {
          handleAuthExpired();
          return;
        }
        await deleteGoogleTask(token, task.taskListId, task.id);
        setTasks((prev) => prev.filter((t) => t.id !== task.id));
        showToast('Task deleted.');
      },
    });
  };

  const requestDeleteNote = (note: WorkspaceNote) => {
    if (!user?.uid) return;
    const uid = user.uid;
    setPendingConfirmation({
      id: `del-note-${Date.now()}`,
      title: 'Delete note?',
      description: 'This permanently deletes the note from your workspace.',
      confirmLabel: 'Delete Note',
      variant: 'danger',
      affectedItems: [{ id: note.id, title: note.title, subtitle: note.category }],
      onConfirm: async () => {
        await deleteNote(uid, note.id);
        showToast('Note deleted.');
      },
    });
  };

  const requestDeleteReminder = (reminder: WorkspaceReminder) => {
    if (!user?.uid) return;
    const uid = user.uid;
    setPendingConfirmation({
      id: `del-rem-${Date.now()}`,
      title: 'Delete reminder?',
      description: 'This removes the scheduled reminder and its alarm.',
      confirmLabel: 'Delete Reminder',
      variant: 'danger',
      affectedItems: [{ id: reminder.id, title: reminder.title }],
      onConfirm: async () => {
        await deleteReminder(uid, reminder.id);
        showToast('Reminder deleted.');
      },
    });
  };

  const requestDeleteExercise = (entry: ExerciseEntry) => {
    if (!user?.uid) return;
    const uid = user.uid;
    setPendingConfirmation({
      id: `del-ex-${Date.now()}`,
      title: 'Remove exercise entry?',
      description: 'Removes this logged workout from today’s health log.',
      confirmLabel: 'Remove Entry',
      variant: 'danger',
      affectedItems: [
        {
          id: entry.id,
          title: entry.activity,
          subtitle: `${entry.durationMinutes} min · ${entry.intensity}`,
        },
      ],
      onConfirm: async () => {
        await deleteExerciseEntry(uid, entry.id);
        showToast('Exercise entry removed.');
      },
    });
  };

  const executePendingConfirmation = async () => {
    if (!pendingConfirmation) return;
    setIsConfirmSubmitting(true);
    try {
      await pendingConfirmation.onConfirm();
      setPendingConfirmation(null);
    } catch (err) {
      if (err instanceof GmailAuthError) {
        setPendingConfirmation(null);
        handleAuthExpired(err.message);
      } else {
        setLoadError(err instanceof Error ? err.message : 'Action failed.');
        setPendingConfirmation(null);
      }
    } finally {
      setIsConfirmSubmitting(false);
    }
  };

  // Handle AI Quick Capture actions
  const handleConfirmParsedEvent = (parsed: ParsedCaptureResult) => {
    const startDate =
      parsed.dateTimeIso && !Number.isNaN(new Date(parsed.dateTimeIso).getTime())
        ? new Date(parsed.dateTimeIso)
        : new Date(Date.now() + 60 * 60 * 1000);
    requestCreateEvent({
      summary: parsed.title,
      startIso: startDate.toISOString(),
      durationMinutes: parsed.durationMinutes || 30,
      location: '',
      description: parsed.notes,
    });
  };

  const handleConfirmParsedTask = (parsed: ParsedCaptureResult) => {
    requestCreateTask({
      title: parsed.title,
      notes: parsed.notes,
      dueIso:
        parsed.dateTimeIso && !Number.isNaN(new Date(parsed.dateTimeIso).getTime())
          ? new Date(parsed.dateTimeIso).toISOString()
          : '',
    });
  };

  const handleSaveParsedReminder = async (parsed: ParsedCaptureResult) => {
    if (!user?.uid) return;
    const dueAtMs =
      parsed.dateTimeIso && !Number.isNaN(new Date(parsed.dateTimeIso).getTime())
        ? new Date(parsed.dateTimeIso).getTime()
        : Date.now() + 30 * 60 * 1000;
    await createReminder(user.uid, {
      title: parsed.title,
      dueAtMs,
      repeat: 'none',
      alarmEnabled: true,
    });
    showToast(`Reminder set for ${new Date(dueAtMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`);
  };

  const handleSaveParsedNote = async (parsed: ParsedCaptureResult, category: NoteCategory) => {
    if (!user?.uid) return;
    await createNote(user.uid, {
      title: parsed.title,
      content: parsed.notes || parsed.title,
      category,
      pinned: false,
    });
    showToast('Saved to Notes.');
  };

  const handleSaveParsedExercise = async (parsed: ParsedCaptureResult) => {
    if (!user?.uid) return;
    await addExerciseEntry(user.uid, todayKey, {
      activity: parsed.title,
      durationMinutes: parsed.durationMinutes || 30,
      intensity: parsed.intensity || 'moderate',
      notes: parsed.notes,
    });
    showToast('Exercise logged to today’s Health tracker.');
  };

  const handleLogParsedWorkMinutes = async (minutes: number) => {
    if (!user?.uid) return;
    await saveDailyHealthLog(user.uid, todayKey, {
      workMinutes: healthLog.workMinutes + minutes,
    });
    showToast(`Logged ${minutes} work minutes.`);
  };

  const handleLogWorkSession = async () => {
    if (!user?.uid || workSessionSeconds < 60) return;
    const mins = Math.max(1, Math.round(workSessionSeconds / 60));
    setWorkTimerRunning(false);
    setWorkSessionSeconds(0);
    await saveDailyHealthLog(user.uid, todayKey, {
      workMinutes: healthLog.workMinutes + mins,
    });
    showToast(`Saved ${mins}m work session.`);
  };

  const handleSnoozeAlarm = () => {
    if (!activeAlarm) return;
    const snoozeUntil = Date.now() + 5 * 60 * 1000;
    setFiredAlarmKeys((prev) => ({ ...prev, [activeAlarm.id]: snoozeUntil }));
    setActiveAlarm(null);
    showToast('Alarm snoozed for 5 minutes.');
  };

  if (needsAuth) {
    return (
      <SignInView
        onSignIn={handleLogin}
        isLoggingIn={isLoggingIn}
        errorMessage={authError}
        hasExpiredSession={hasExpiredSession}
        userEmailHint={user?.email}
      />
    );
  }

  const activeMeta = getBucketMeta(activeBucket);
  const openTasksCount = tasks.filter((t) => !t.completed).length;
  const activeRemindersCount = reminders.filter((r) => !r.completed).length;

  const sectionTitle = (() => {
    switch (activeSection) {
      case 'overview':
        return 'Today & AI Brief';
      case 'inbox':
        return `Inbox / ${activeMeta.label}`;
      case 'calendar':
        return 'Calendar & Alarms';
      case 'tasks':
        return 'Tasks & Reminders';
      case 'notes':
        return 'Notes';
      case 'health':
        return 'Health & Rhythm';
    }
  })();

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-slate-50 border-r border-slate-200 overflow-y-auto">
      <div>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-white">
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Daybreak Inbox
          </span>
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(false)}
            aria-label="Close navigation"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav aria-label="Workspace navigation" className="px-3 py-4 space-y-1">
          <button
            type="button"
            onClick={() => handleNavigateSection('overview')}
            className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              activeSection === 'overview'
                ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                : 'text-slate-700 hover:bg-slate-200/50 border border-transparent'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <LayoutDashboard
                className={`h-4 w-4 ${
                  activeSection === 'overview' ? 'text-blue-600' : 'text-slate-500'
                }`}
                aria-hidden="true"
              />
              <span>Today & AI Brief</span>
            </span>
          </button>

          <div className="pt-3 pb-1 px-2 text-xs font-medium text-slate-500">
            Gmail Triage
          </div>

          {(
            [
              {
                id: 'action' as TriageBucket,
                label: 'Action Needed',
                icon: CheckSquare,
                iconClass: 'text-red-600',
              },
              {
                id: 'waiting' as TriageBucket,
                label: 'Waiting on Reply',
                icon: Clock,
                iconClass: 'text-amber-600',
              },
              {
                id: 'fyi' as TriageBucket,
                label: 'FYI Newsletters',
                icon: Newspaper,
                iconClass: 'text-slate-600',
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeSection === 'inbox' && activeBucket === item.id;
            const counts = bucketCounts[item.id];

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectBucket(item.id)}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                    : 'text-slate-700 hover:bg-slate-200/50 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${active ? item.iconClass : 'text-slate-500'}`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                <span className="shrink-0 font-mono text-xs text-slate-500 tabular-nums">
                  {counts.total}
                </span>
              </button>
            );
          })}

          <div className="pt-3 pb-1 px-2 text-xs font-medium text-slate-500">
            Workspace & Health
          </div>

          <button
            type="button"
            onClick={() => handleNavigateSection('calendar')}
            className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              activeSection === 'calendar'
                ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                : 'text-slate-700 hover:bg-slate-200/50 border border-transparent'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Calendar
                className={`h-4 w-4 ${
                  activeSection === 'calendar' ? 'text-blue-600' : 'text-slate-500'
                }`}
                aria-hidden="true"
              />
              <span>Calendar & Alarms</span>
            </span>
            <span className="font-mono text-xs text-slate-500 tabular-nums">{events.length}</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavigateSection('tasks')}
            className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              activeSection === 'tasks'
                ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                : 'text-slate-700 hover:bg-slate-200/50 border border-transparent'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <CheckSquare
                className={`h-4 w-4 ${
                  activeSection === 'tasks' ? 'text-blue-600' : 'text-slate-500'
                }`}
                aria-hidden="true"
              />
              <span>Tasks & Reminders</span>
            </span>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {openTasksCount + activeRemindersCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleNavigateSection('notes')}
            className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              activeSection === 'notes'
                ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                : 'text-slate-700 hover:bg-slate-200/50 border border-transparent'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <FileText
                className={`h-4 w-4 ${
                  activeSection === 'notes' ? 'text-blue-600' : 'text-slate-500'
                }`}
                aria-hidden="true"
              />
              <span>Notes</span>
            </span>
            <span className="font-mono text-xs text-slate-500 tabular-nums">{notes.length}</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavigateSection('health')}
            className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              activeSection === 'health'
                ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                : 'text-slate-700 hover:bg-slate-200/50 border border-transparent'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Activity
                className={`h-4 w-4 ${
                  activeSection === 'health' ? 'text-emerald-600' : 'text-slate-500'
                }`}
                aria-hidden="true"
              />
              <span>Health & Rhythm</span>
            </span>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {workTimerRunning ? 'Live' : `${healthLog.workMinutes}m`}
            </span>
          </button>
        </nav>

        {(activeSection === 'inbox' || activeSection === 'overview') && (
          <div className="mx-3 border-t border-slate-200 pt-3.5 px-2">
            <div className="text-xs font-medium text-slate-500">Email Window</div>
            <div className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-slate-200/70 p-1">
              {(['7d', '14d', '30d'] as TimeWindow[]).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setTimeWindow(w)}
                  className={`rounded-md py-1 font-mono text-xs font-medium transition-colors tabular-nums ${
                    timeWindow === w
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mx-3 mt-4 border-t border-slate-200 pt-3.5 px-2 space-y-1.5 text-xs">
          <div className="flex items-center justify-between text-slate-700">
            <span>Cleared today</span>
            <span className="font-mono font-medium text-emerald-700 tabular-nums">
              {clearedThisSession}
            </span>
          </div>
          {lastSyncedAt && (
            <div className="flex items-center justify-between text-slate-500">
              <span>Last synced</span>
              <span className="font-mono tabular-nums">
                {new Date(lastSyncedAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Connected Google account footer */}
      <div className="border-t border-slate-200 bg-white px-4 py-3.5 mt-4">
        <div className="flex items-center gap-3">
          {user?.photoURL ? (
            <img
              src={user.photoURL}
              alt={user.displayName || gmailAddress || 'User profile'}
              referrerPolicy="no-referrer"
              className="h-8 w-8 shrink-0 rounded-full border border-slate-200 object-cover"
            />
          ) : (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-xs font-semibold text-slate-700">
              {(gmailAddress || user?.email || 'G')[0].toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-semibold text-slate-900">
              {user?.displayName || 'Google Connected'}
            </div>
            <div className="truncate font-mono text-[11px] text-slate-500">
              {gmailAddress || user?.email}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-50 text-slate-900">
      <aside className="hidden w-64 shrink-0 lg:block">{sidebarContent}</aside>

      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/35"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[80vw]">{sidebarContent}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open workspace navigation"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 lg:hidden shrink-0"
            >
              <Menu className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-500 whitespace-nowrap">
                Workspace
              </span>
              <span className="hidden sm:inline text-slate-300" aria-hidden="true">
                /
              </span>
              <h1 className="truncate font-semibold text-slate-900">{sectionTitle}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                accessToken &&
                syncGoogleWorkspace(
                  accessToken,
                  gmailAddress || user?.email || '',
                  timeWindow,
                  selectedTaskListId
                )
              }
              disabled={isLoadingWorkspace}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoadingWorkspace ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{isLoadingWorkspace ? 'Syncing...' : 'Sync Google'}</span>
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        {/* Active Live Alarm Banner */}
        {activeAlarm && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-300 bg-amber-50 px-5 py-3 text-sm text-amber-950"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Bell className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <div className="min-w-0">
                <span className="font-semibold">{activeAlarm.title}</span>
                <span className="ml-2 text-xs text-amber-800">{activeAlarm.subtitle}</span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {activeAlarm.meetLink && (
                <a
                  href={activeAlarm.meetLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                >
                  Join Meeting
                </a>
              )}
              <button
                type="button"
                onClick={handleSnoozeAlarm}
                className="rounded-md border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100"
              >
                Snooze 5m
              </button>
              <button
                type="button"
                onClick={() => setActiveAlarm(null)}
                className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {disabledApis.length > 0 && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-5 py-3 text-xs text-amber-950"
          >
            <div className="min-w-0 space-y-1">
              <div className="font-semibold">
                Enable Google Workspace API(s) in your Google Cloud project to finish connecting
              </div>
              <div className="flex flex-wrap items-center gap-3 text-amber-900">
                {disabledApis.map((api) => (
                  <a
                    key={api.url}
                    href={api.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-blue-700 underline hover:no-underline"
                  >
                    Enable {api.label}
                  </a>
                ))}
                <span className="text-amber-800">
                  After enabling, wait a minute for propagation and click Retry Sync.
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                accessToken &&
                syncGoogleWorkspace(
                  accessToken,
                  gmailAddress || user?.email || '',
                  timeWindow,
                  selectedTaskListId
                )
              }
              disabled={isLoadingWorkspace}
              className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {isLoadingWorkspace ? 'Syncing...' : 'Retry Sync'}
            </button>
          </div>
        )}

        {loadError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 border-b border-red-200 bg-red-50 px-5 py-2.5 text-xs text-red-800"
          >
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => setLoadError(null)}
              className="font-medium underline hover:no-underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Active Workspace View */}
        <div className="min-h-0 flex-1">
          {activeSection === 'overview' && (
            <OverviewPanel
              threads={effectiveThreads}
              events={events}
              tasks={tasks}
              reminders={reminders}
              healthLog={healthLog}
              exercises={exercises}
              preferences={preferences}
              workSessionSeconds={workSessionSeconds}
              onNavigateSection={handleNavigateSection}
              onConfirmParsedEvent={handleConfirmParsedEvent}
              onConfirmParsedTask={handleConfirmParsedTask}
              onSaveParsedReminder={handleSaveParsedReminder}
              onSaveParsedNote={handleSaveParsedNote}
              onSaveParsedExercise={handleSaveParsedExercise}
              onLogParsedWorkMinutes={handleLogParsedWorkMinutes}
            />
          )}

          {activeSection === 'inbox' && (
            <div className="grid h-full grid-cols-1 lg:grid-cols-[400px_1fr] xl:grid-cols-[430px_1fr]">
              <div className={`${mobileShowDetail ? 'hidden lg:block' : 'block'} min-h-0`}>
                <ThreadListPane
                  bucket={activeBucket}
                  threads={visibleThreads}
                  selectedThreadId={selectedThreadId}
                  checkedIds={checkedIds}
                  searchQuery={searchQuery}
                  sortOrder={sortOrder}
                  isLoading={isLoadingWorkspace}
                  onSearchChange={setSearchQuery}
                  onSortChange={setSortOrder}
                  onSelectThread={(id) => {
                    setSelectedThreadId(id);
                    setMobileShowDetail(true);
                  }}
                  onToggleCheck={handleToggleCheck}
                  onToggleCheckAll={handleToggleCheckAll}
                  onRequestArchive={requestArchive}
                  onRequestMarkRead={requestMarkRead}
                  onRequestToggleStar={requestToggleStar}
                  onRefresh={() =>
                    accessToken &&
                    syncGoogleWorkspace(
                      accessToken,
                      gmailAddress || user?.email || '',
                      timeWindow,
                      selectedTaskListId
                    )
                  }
                />
              </div>

              <div className={`${mobileShowDetail ? 'block' : 'hidden lg:block'} min-h-0`}>
                <ThreadDetailPane
                  thread={selectedThread}
                  detail={selectedThread ? detailCache[selectedThread.id] ?? null : null}
                  isLoadingDetail={isLoadingDetail}
                  detailError={detailError}
                  onBackMobile={() => setMobileShowDetail(false)}
                  onMoveBucket={handleMoveBucket}
                  onRequestArchive={(t) => requestArchive([t])}
                  onRequestMarkRead={(t, markRead) => requestMarkRead([t], markRead)}
                  onRequestToggleStar={requestToggleStar}
                  onRequestSendReply={requestSendReply}
                  replyTextareaRef={replyTextareaRef}
                />
              </div>
            </div>
          )}

          {activeSection === 'calendar' && (
            <CalendarAlarmsView
              events={events}
              isLoading={isLoadingEvents}
              preferences={preferences}
              eventAlarms={eventAlarms}
              onUpdatePreferences={async (patch) => {
                if (user?.uid) await saveWorkspacePreferences(user.uid, patch);
              }}
              onUpdateEventAlarm={async (evId, override) => {
                if (user?.uid) await saveEventAlarmOverride(user.uid, evId, override);
              }}
              onRequestCreateEvent={requestCreateEvent}
              onRequestDeleteEvent={requestDeleteEvent}
            />
          )}

          {activeSection === 'tasks' && (
            <TasksRemindersView
              taskLists={taskLists}
              selectedListId={selectedTaskListId}
              tasks={tasks}
              isLoadingTasks={isLoadingTasks}
              onSelectList={handleSelectTaskList}
              onRequestCreateTask={requestCreateTask}
              onRequestToggleTask={requestToggleTask}
              onRequestDeleteTask={requestDeleteTask}
              reminders={reminders}
              onCreateReminder={async (input: {
                title: string;
                dueAtMs: number;
                repeat: ReminderRepeat;
                alarmEnabled: boolean;
              }) => {
                if (!user?.uid) return;
                await createReminder(user.uid, input);
                showToast('Reminder scheduled.');
              }}
              onToggleReminderComplete={async (rem) => {
                if (!user?.uid) return;
                await updateReminder(user.uid, rem.id, { completed: !rem.completed });
              }}
              onToggleReminderAlarm={async (rem) => {
                if (!user?.uid) return;
                await updateReminder(user.uid, rem.id, { alarmEnabled: !rem.alarmEnabled });
              }}
              onDeleteReminder={requestDeleteReminder}
            />
          )}

          {activeSection === 'notes' && (
            <NotesView
              notes={notes}
              onCreateNote={async (input) => {
                if (!user?.uid) return '';
                return createNote(user.uid, input);
              }}
              onUpdateNote={async (noteId, patch) => {
                if (!user?.uid) return;
                await updateNote(user.uid, noteId, patch);
                showToast('Note saved.');
              }}
              onRequestDeleteNote={requestDeleteNote}
            />
          )}

          {activeSection === 'health' && (
            <HealthWellnessView
              healthLog={healthLog}
              exercises={exercises}
              preferences={preferences}
              workTimerRunning={workTimerRunning}
              workSessionSeconds={workSessionSeconds}
              onToggleWorkTimer={() => setWorkTimerRunning((v) => !v)}
              onLogWorkSession={handleLogWorkSession}
              onUpdateHealthLog={async (patch) => {
                if (user?.uid) await saveDailyHealthLog(user.uid, todayKey, patch);
              }}
              onUpdatePreferences={async (patch) => {
                if (user?.uid) await saveWorkspacePreferences(user.uid, patch);
              }}
              onAddExercise={async (input) => {
                if (!user?.uid) return;
                await addExerciseEntry(user.uid, todayKey, input);
                showToast('Exercise logged.');
              }}
              onRequestDeleteExercise={requestDeleteExercise}
            />
          )}
        </div>
      </div>

      <ConfirmActionModal
        pending={pendingConfirmation}
        isSubmitting={isConfirmSubmitting}
        onClose={() => !isConfirmSubmitting && setPendingConfirmation(null)}
        onConfirm={executePendingConfirmation}
      />

      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-40 flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-lg"
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}

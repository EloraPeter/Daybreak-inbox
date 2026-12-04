import { useState } from 'react';
import { Bell, BellOff, Check, Plus, Trash2 } from 'lucide-react';
import {
  GoogleTaskItem,
  GoogleTaskList,
  ReminderRepeat,
  WorkspaceReminder,
} from '../types/workspace';

interface TasksRemindersViewProps {
  taskLists: GoogleTaskList[];
  selectedListId: string;
  tasks: GoogleTaskItem[];
  isLoadingTasks: boolean;
  onSelectList: (listId: string) => void;
  onRequestCreateTask: (params: { title: string; notes: string; dueIso: string }) => void;
  onRequestToggleTask: (task: GoogleTaskItem) => void;
  onRequestDeleteTask: (task: GoogleTaskItem) => void;
  reminders: WorkspaceReminder[];
  onCreateReminder: (input: {
    title: string;
    dueAtMs: number;
    repeat: ReminderRepeat;
    alarmEnabled: boolean;
  }) => Promise<void>;
  onToggleReminderComplete: (reminder: WorkspaceReminder) => Promise<void>;
  onToggleReminderAlarm: (reminder: WorkspaceReminder) => Promise<void>;
  onDeleteReminder: (reminder: WorkspaceReminder) => void;
}

export function TasksRemindersView({
  taskLists,
  selectedListId,
  tasks,
  isLoadingTasks,
  onSelectList,
  onRequestCreateTask,
  onRequestToggleTask,
  onRequestDeleteTask,
  reminders,
  onCreateReminder,
  onToggleReminderComplete,
  onToggleReminderAlarm,
  onDeleteReminder,
}: TasksRemindersViewProps) {
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDueDate, setTaskDueDate] = useState('');
  const [taskNotes, setTaskNotes] = useState('');
  const [showCompletedTasks, setShowCompletedTasks] = useState(false);

  const [remTitle, setRemTitle] = useState('');
  const [remDateTime, setRemDateTime] = useState(() => {
    const d = new Date(Date.now() + 30 * 60 * 1000);
    const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
  });
  const [remRepeat, setRemRepeat] = useState<ReminderRepeat>('none');
  const [isAddingReminder, setIsAddingReminder] = useState(false);

  const visibleTasks = tasks.filter((t) => (showCompletedTasks ? true : !t.completed));

  const handleCreateTaskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    onRequestCreateTask({
      title: taskTitle.trim(),
      notes: taskNotes.trim(),
      dueIso: taskDueDate ? `${taskDueDate}T09:00:00.000Z` : '',
    });
    setTaskTitle('');
    setTaskNotes('');
    setTaskDueDate('');
  };

  const handleCreateReminderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remTitle.trim() || !remDateTime) return;
    setIsAddingReminder(true);
    try {
      await onCreateReminder({
        title: remTitle.trim(),
        dueAtMs: new Date(remDateTime).getTime(),
        repeat: remRepeat,
        alarmEnabled: true,
      });
      setRemTitle('');
    } finally {
      setIsAddingReminder(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-slate-50 px-5 py-6 sm:px-8">
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Left: Google Tasks */}
        <section className="flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Google Tasks</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Synced directly with your Google Tasks account
                </p>
              </div>

              <div className="flex items-center gap-2">
                {taskLists.length > 0 && (
                  <select
                    value={selectedListId}
                    onChange={(e) => onSelectList(e.target.value)}
                    aria-label="Select Google Task list"
                    className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
                  >
                    {taskLists.map((list) => (
                      <option key={list.id} value={list.id}>
                        {list.title}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  onClick={() => setShowCompletedTasks((v) => !v)}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
                >
                  {showCompletedTasks ? 'Hide Done' : 'Show Done'}
                </button>
              </div>
            </div>

            <form onSubmit={handleCreateTaskSubmit} className="mt-4 space-y-2.5">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="Add a Google Task..."
                  className="h-9 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
                <input
                  type="date"
                  value={taskDueDate}
                  onChange={(e) => setTaskDueDate(e.target.value)}
                  aria-label="Due date"
                  className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs text-slate-700 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!taskTitle.trim()}
                  className="inline-flex h-9 items-center gap-1 rounded-lg bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add</span>
                </button>
              </div>
              <input
                type="text"
                value={taskNotes}
                onChange={(e) => setTaskNotes(e.target.value)}
                placeholder="Optional task details..."
                className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </form>
          </div>

          <div className="flex-1 divide-y divide-slate-200">
            {isLoadingTasks ? (
              <div className="p-5 space-y-3 animate-pulse">
                <div className="h-10 rounded bg-slate-100" />
                <div className="h-10 rounded bg-slate-100" />
                <div className="h-10 rounded bg-slate-100" />
              </div>
            ) : visibleTasks.length === 0 ? (
              <div className="px-5 py-12 text-center text-xs text-slate-500">
                No tasks to show in this list.
              </div>
            ) : (
              visibleTasks.map((task) => (
                <div
                  key={task.id}
                  className="flex items-start justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => onRequestToggleTask(task)}
                      aria-label={task.completed ? `Reopen ${task.title}` : `Complete ${task.title}`}
                      className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded border transition-colors ${
                        task.completed
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-slate-300 bg-white text-transparent hover:border-blue-600'
                      }`}
                    >
                      <Check className="h-3 w-3" aria-hidden="true" />
                    </button>

                    <div className="min-w-0">
                      <div
                        className={`text-sm font-medium ${
                          task.completed ? 'line-through text-slate-400' : 'text-slate-900'
                        }`}
                      >
                        {task.title}
                      </div>
                      {task.notes && (
                        <p className="mt-0.5 text-xs text-slate-500 line-clamp-2">{task.notes}</p>
                      )}
                      {task.dueIso && (
                        <div className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                          Due {new Date(task.dueIso).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                        </div>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onRequestDeleteTask(task)}
                    title="Delete task"
                    aria-label={`Delete ${task.title}`}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Right: Timed Reminders with Live Alarms */}
        <section className="flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Timed Reminders</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Personal alerts connected to the live workspace alarm chime
              </p>
            </div>

            <form onSubmit={handleCreateReminderSubmit} className="mt-4 space-y-2.5">
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={remTitle}
                  onChange={(e) => setRemTitle(e.target.value)}
                  placeholder="Remind me to..."
                  className="h-9 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!remTitle.trim() || isAddingReminder}
                  className="inline-flex h-9 items-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isAddingReminder ? 'Saving...' : 'Set'}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="datetime-local"
                  required
                  value={remDateTime}
                  onChange={(e) => setRemDateTime(e.target.value)}
                  aria-label="Reminder time"
                  className="h-8 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs text-slate-800 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
                <select
                  value={remRepeat}
                  onChange={(e) => setRemRepeat(e.target.value as ReminderRepeat)}
                  aria-label="Repeat frequency"
                  className="h-8 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-700 focus:border-blue-600 focus:bg-white focus:outline-none"
                >
                  <option value="none">Once</option>
                  <option value="daily">Every day</option>
                  <option value="weekdays">Weekdays</option>
                </select>
              </div>
            </form>
          </div>

          <div className="flex-1 divide-y divide-slate-200">
            {reminders.length === 0 ? (
              <div className="px-5 py-12 text-center text-xs text-slate-500">
                No reminders scheduled yet.
              </div>
            ) : (
              reminders.map((rem) => {
                const isOverdue = !rem.completed && rem.dueAtMs < Date.now();
                return (
                  <div
                    key={rem.id}
                    className="flex items-start justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => void onToggleReminderComplete(rem)}
                        aria-label={rem.completed ? `Reopen ${rem.title}` : `Complete ${rem.title}`}
                        className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded border transition-colors ${
                          rem.completed
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-slate-300 bg-white text-transparent hover:border-blue-600'
                        }`}
                      >
                        <Check className="h-3 w-3" aria-hidden="true" />
                      </button>

                      <div className="min-w-0">
                        <div
                          className={`text-sm font-medium ${
                            rem.completed ? 'line-through text-slate-400' : 'text-slate-900'
                          }`}
                        >
                          {rem.title}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span
                            className={`font-mono tabular-nums ${
                              isOverdue ? 'font-medium text-red-700' : ''
                            }`}
                          >
                            {new Date(rem.dueAtMs).toLocaleString([], {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                          {rem.repeat !== 'none' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="capitalize">{rem.repeat}</span>
                            </>
                          )}
                          {isOverdue && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-red-700">Due</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void onToggleReminderAlarm(rem)}
                        title={rem.alarmEnabled ? 'Mute reminder alarm' : 'Enable reminder alarm'}
                        aria-label={rem.alarmEnabled ? 'Mute reminder alarm' : 'Enable reminder alarm'}
                        className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
                          rem.alarmEnabled
                            ? 'text-blue-700 hover:bg-blue-50'
                            : 'text-slate-400 hover:bg-slate-100'
                        }`}
                      >
                        {rem.alarmEnabled ? (
                          <Bell className="h-3.5 w-3.5" />
                        ) : (
                          <BellOff className="h-3.5 w-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteReminder(rem)}
                        title="Delete reminder"
                        aria-label={`Delete ${rem.title}`}
                        className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

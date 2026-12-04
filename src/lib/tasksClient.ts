import { GmailAuthError } from './gmailClient';
import { GoogleTaskItem, GoogleTaskList } from '../types/workspace';

const TASKS_API_BASE = 'https://tasks.googleapis.com/tasks/v1';

interface RawTaskList {
  id?: string;
  title?: string;
}

interface RawTask {
  id?: string;
  title?: string;
  notes?: string;
  due?: string;
  status?: string;
  updated?: string;
}

async function tasksFetch<T>(path: string, accessToken: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${TASKS_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 401) {
    throw new GmailAuthError('Your Google session expired. Please sign in again.');
  }

  if (!res.ok) {
    let msg = `Google Tasks error (${res.status})`;
    try {
      const errBody = (await res.json()) as { error?: { message?: string } };
      if (errBody?.error?.message) msg = errBody.error.message;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }

  if (res.status === 204) return {} as T;
  return (await res.json()) as T;
}

export async function fetchTaskLists(accessToken: string): Promise<GoogleTaskList[]> {
  const data = await tasksFetch<{ items?: RawTaskList[] }>('/users/@me/lists?maxResults=20', accessToken);
  return (data.items ?? [])
    .filter((l) => Boolean(l.id))
    .map((l) => ({
      id: l.id ?? '',
      title: l.title?.trim() || 'My Tasks',
    }));
}

export async function fetchTasksForList(
  accessToken: string,
  taskListId: string
): Promise<GoogleTaskItem[]> {
  const data = await tasksFetch<{ items?: RawTask[] }>(
    `/lists/${encodeURIComponent(taskListId)}/tasks?showCompleted=true&showHidden=false&maxResults=100`,
    accessToken
  );

  return (data.items ?? [])
    .filter((t) => Boolean(t.id) && Boolean(t.title?.trim()))
    .map((t) => ({
      id: t.id ?? '',
      taskListId,
      title: t.title?.trim() || '',
      notes: t.notes?.trim() || '',
      dueIso: t.due ?? '',
      completed: t.status === 'completed',
      updatedIso: t.updated ?? '',
    }));
}

export async function createGoogleTask(
  accessToken: string,
  taskListId: string,
  params: { title: string; notes?: string; dueIso?: string }
): Promise<GoogleTaskItem> {
  const body: Record<string, string> = {
    title: params.title.trim(),
  };
  if (params.notes?.trim()) body.notes = params.notes.trim();
  if (params.dueIso) {
    const parsed = new Date(params.dueIso);
    if (!Number.isNaN(parsed.getTime())) {
      body.due = parsed.toISOString();
    }
  }

  const created = await tasksFetch<RawTask>(
    `/lists/${encodeURIComponent(taskListId)}/tasks`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(body),
    }
  );

  return {
    id: created.id ?? `${Date.now()}`,
    taskListId,
    title: created.title ?? params.title,
    notes: created.notes ?? '',
    dueIso: created.due ?? '',
    completed: created.status === 'completed',
    updatedIso: created.updated ?? new Date().toISOString(),
  };
}

export async function toggleGoogleTaskStatus(
  accessToken: string,
  taskListId: string,
  taskId: string,
  completed: boolean
): Promise<void> {
  await tasksFetch(
    `/lists/${encodeURIComponent(taskListId)}/tasks/${encodeURIComponent(taskId)}`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify({
        status: completed ? 'completed' : 'needsAction',
        completed: completed ? new Date().toISOString() : null,
      }),
    }
  );
}

export async function deleteGoogleTask(
  accessToken: string,
  taskListId: string,
  taskId: string
): Promise<void> {
  await tasksFetch(
    `/lists/${encodeURIComponent(taskListId)}/tasks/${encodeURIComponent(taskId)}`,
    accessToken,
    { method: 'DELETE' }
  );
}

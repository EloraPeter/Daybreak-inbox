import { GmailAuthError } from './gmailClient';
import { CalendarEventItem } from '../types/workspace';

const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3';

interface RawCalendarEvent {
  id?: string;
  summary?: string;
  description?: string;
  location?: string;
  status?: string;
  htmlLink?: string;
  hangoutLink?: string;
  conferenceData?: {
    entryPoints?: Array<{ entryPointType?: string; uri?: string }>;
  };
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  attendees?: Array<{ email?: string }>;
}

function safeHttpsUrl(url: string | undefined): string {
  if (!url) return '';
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

async function calendarFetch<T>(path: string, accessToken: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${CALENDAR_API_BASE}${path}`, {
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
    let msg = `Google Calendar error (${res.status})`;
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

export async function fetchUpcomingEvents(
  accessToken: string,
  daysAhead = 7
): Promise<CalendarEventItem[]> {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const endWindow = new Date(startOfToday.getTime() + daysAhead * 24 * 60 * 60 * 1000);

  const params = new URLSearchParams({
    singleEvents: 'true',
    orderBy: 'startTime',
    timeMin: startOfToday.toISOString(),
    timeMax: endWindow.toISOString(),
    maxResults: '50',
  });

  const data = await calendarFetch<{ items?: RawCalendarEvent[] }>(
    `/calendars/primary/events?${params.toString()}`,
    accessToken
  );

  return (data.items ?? [])
    .filter((ev) => ev.id && ev.status !== 'cancelled')
    .map((ev) => {
      const isAllDay = Boolean(ev.start?.date && !ev.start?.dateTime);
      const startStr = ev.start?.dateTime ?? (ev.start?.date ? `${ev.start.date}T00:00:00` : '');
      const endStr = ev.end?.dateTime ?? (ev.end?.date ? `${ev.end.date}T23:59:59` : '');
      const videoEntry = ev.conferenceData?.entryPoints?.find(
        (ep) => ep.entryPointType === 'video' && ep.uri
      );
      const meetLink = safeHttpsUrl(ev.hangoutLink || videoEntry?.uri);

      return {
        id: ev.id ?? '',
        summary: ev.summary?.trim() || '(Untitled event)',
        description: ev.description?.trim() || '',
        location: ev.location?.trim() || '',
        startMs: startStr ? new Date(startStr).getTime() : Date.now(),
        endMs: endStr ? new Date(endStr).getTime() : Date.now() + 30 * 60 * 1000,
        isAllDay,
        meetLink,
        htmlLink: safeHttpsUrl(ev.htmlLink),
        attendeesCount: ev.attendees?.length ?? 0,
        status: ev.status ?? 'confirmed',
      };
    });
}

export async function createCalendarEvent(
  accessToken: string,
  params: {
    summary: string;
    startIso: string;
    durationMinutes: number;
    description?: string;
    location?: string;
  }
): Promise<CalendarEventItem> {
  const startDate = new Date(params.startIso);
  const endDate = new Date(startDate.getTime() + Math.max(10, params.durationMinutes) * 60 * 1000);

  const created = await calendarFetch<RawCalendarEvent>(
    '/calendars/primary/events',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        summary: params.summary.trim(),
        description: params.description?.trim() ?? '',
        location: params.location?.trim() ?? '',
        start: { dateTime: startDate.toISOString() },
        end: { dateTime: endDate.toISOString() },
      }),
    }
  );

  return {
    id: created.id ?? `${Date.now()}`,
    summary: created.summary ?? params.summary,
    description: created.description ?? '',
    location: created.location ?? '',
    startMs: startDate.getTime(),
    endMs: endDate.getTime(),
    isAllDay: false,
    meetLink: safeHttpsUrl(created.hangoutLink),
    htmlLink: safeHttpsUrl(created.htmlLink),
    attendeesCount: created.attendees?.length ?? 0,
    status: created.status ?? 'confirmed',
  };
}

export async function deleteCalendarEvent(
  accessToken: string,
  eventId: string
): Promise<void> {
  await calendarFetch(`/calendars/primary/events/${encodeURIComponent(eventId)}`, accessToken, {
    method: 'DELETE',
  });
}

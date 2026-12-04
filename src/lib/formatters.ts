import { TriageBucket } from '../types/gmail';

export function formatRelativeDate(ms: number): string {
  const now = new Date();
  const date = new Date(ms);
  const diffMs = now.getTime() - ms;
  const diffHours = diffMs / (1000 * 60 * 60);

  const sameDay =
    now.getFullYear() === date.getFullYear() &&
    now.getMonth() === date.getMonth() &&
    now.getDate() === date.getDate();

  if (sameDay) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  if (diffHours < 48 && now.getDate() - date.getDate() === 1) {
    return 'Yesterday';
  }

  if (now.getFullYear() === date.getFullYear()) {
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }

  return date.toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' });
}

export function formatExactDateTime(ms: number): string {
  return new Date(ms).toLocaleString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exp = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, exp);
  return `${value >= 10 || exp === 0 ? Math.round(value) : value.toFixed(1)} ${units[exp]}`;
}

export function getBucketMeta(bucket: TriageBucket): {
  label: string;
  shortLabel: string;
  description: string;
  accentTextClass: string;
} {
  switch (bucket) {
    case 'action':
      return {
        label: 'Action Needed',
        shortLabel: 'Action',
        description: 'Direct threads awaiting your response or decision',
        accentTextClass: 'text-red-700',
      };
    case 'waiting':
      return {
        label: 'Waiting on Reply',
        shortLabel: 'Waiting',
        description: 'Recent threads where you sent the last message',
        accentTextClass: 'text-amber-700',
      };
    case 'fyi':
      return {
        label: 'FYI Newsletters',
        shortLabel: 'FYI',
        description: 'Newsletters, digests, and automated notifications',
        accentTextClass: 'text-slate-600',
      };
  }
}

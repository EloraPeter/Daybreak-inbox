import {
  Archive,
  Check,
  Inbox,
  Mail,
  MailOpen,
  Search,
  Star,
} from 'lucide-react';
import { formatRelativeDate, getBucketMeta } from '../lib/formatters';
import { GmailThreadSummary, SortOrder, TriageBucket } from '../types/gmail';

interface ThreadListPaneProps {
  bucket: TriageBucket;
  threads: GmailThreadSummary[];
  selectedThreadId: string | null;
  checkedIds: Set<string>;
  searchQuery: string;
  sortOrder: SortOrder;
  isLoading: boolean;
  onSearchChange: (value: string) => void;
  onSortChange: (order: SortOrder) => void;
  onSelectThread: (threadId: string) => void;
  onToggleCheck: (threadId: string) => void;
  onToggleCheckAll: () => void;
  onRequestArchive: (threads: GmailThreadSummary[]) => void;
  onRequestMarkRead: (threads: GmailThreadSummary[], markRead: boolean) => void;
  onRequestToggleStar: (thread: GmailThreadSummary) => void;
  onRefresh: () => void;
}

export function ThreadListPane({
  bucket,
  threads,
  selectedThreadId,
  checkedIds,
  searchQuery,
  sortOrder,
  isLoading,
  onSearchChange,
  onSortChange,
  onSelectThread,
  onToggleCheck,
  onToggleCheckAll,
  onRequestArchive,
  onRequestMarkRead,
  onRequestToggleStar,
  onRefresh,
}: ThreadListPaneProps) {
  const bucketMeta = getBucketMeta(bucket);
  const allChecked = threads.length > 0 && threads.every((t) => checkedIds.has(t.id));
  const checkedThreads = threads.filter((t) => checkedIds.has(t.id));
  const inboxFyiThreads = bucket === 'fyi' ? threads.filter((t) => t.isInInbox) : [];

  return (
    <section
      aria-label={`${bucketMeta.label} thread list`}
      className="flex h-full flex-col border-r border-slate-200 bg-white"
    >
      {/* Queue header & search controls */}
      <div className="border-b border-slate-200 px-4 py-3.5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{bucketMeta.label}</h2>
            <p className="mt-0.5 text-xs text-slate-500">{bucketMeta.description}</p>
          </div>

          {bucket === 'fyi' && inboxFyiThreads.length > 0 && (
            <button
              type="button"
              onClick={() => onRequestArchive(inboxFyiThreads)}
              className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0"
            >
              Archive All FYI ({inboxFyiThreads.length})
            </button>
          )}
        </div>

        <div className="mt-3 flex items-center gap-2">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search sender or subject..."
              aria-label="Search threads in queue"
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={sortOrder}
            onChange={(e) => onSortChange(e.target.value as SortOrder)}
            aria-label="Sort threads"
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
          >
            <option value="priority">Sort: Priority</option>
            <option value="newest">Sort: Newest</option>
            <option value="oldest">Sort: Oldest</option>
          </select>
        </div>

        {/* Selection / batch action bar */}
        <div className="mt-2.5 flex min-h-[32px] items-center justify-between gap-2 text-xs text-slate-600">
          <label className="inline-flex cursor-pointer items-center gap-2 select-none">
            <input
              type="checkbox"
              checked={allChecked}
              onChange={onToggleCheckAll}
              disabled={threads.length === 0}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
            <span className="tabular-nums">
              {checkedThreads.length > 0
                ? `${checkedThreads.length} selected`
                : `${threads.length} ${threads.length === 1 ? 'thread' : 'threads'}`}
            </span>
          </label>

          {checkedThreads.length > 0 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onRequestMarkRead(checkedThreads, true)}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0"
              >
                Mark Read
              </button>
              <button
                type="button"
                onClick={() => onRequestArchive(checkedThreads)}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0"
              >
                Archive
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Scrollable thread rows */}
      <div className="flex-1 overflow-y-auto">
        {isLoading ? (
          <div className="divide-y divide-slate-200" aria-busy="true" aria-label="Loading threads">
            {Array.from({ length: 7 }).map((_, idx) => (
              <div key={idx} className="px-4 py-3.5 animate-pulse">
                <div className="flex items-center justify-between gap-3">
                  <div className="h-3.5 w-32 rounded bg-slate-200" />
                  <div className="h-3 w-12 rounded bg-slate-100" />
                </div>
                <div className="mt-2 h-4 w-3/4 rounded bg-slate-200" />
                <div className="mt-1.5 h-3 w-5/6 rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : threads.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-6 py-12 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-500">
              {searchQuery.trim() ? (
                <Search className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Inbox className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <h3 className="mt-4 text-sm font-semibold text-slate-900">
              {searchQuery.trim()
                ? 'No matching threads'
                : `${bucketMeta.label} is clear`}
            </h3>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500">
              {searchQuery.trim()
                ? 'Try clearing your search query or switching to another triage queue.'
                : 'No recent threads match this queue in your selected date window.'}
            </p>
            {searchQuery.trim() ? (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="mt-4 min-h-[36px] rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Clear Search
              </button>
            ) : (
              <button
                type="button"
                onClick={onRefresh}
                className="mt-4 min-h-[36px] rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Refresh Gmail
              </button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-slate-200" role="listbox" aria-label={bucketMeta.label}>
            {threads.map((thread) => {
              const isSelected = thread.id === selectedThreadId;
              const isChecked = checkedIds.has(thread.id);

              return (
                <li
                  key={thread.id}
                  className={`group relative transition-colors ${
                    isSelected
                      ? 'bg-blue-50/70'
                      : thread.isUnread
                        ? 'bg-white hover:bg-slate-50'
                        : 'bg-slate-50/40 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start gap-3 px-4 py-3">
                    <div className="pt-0.5">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={isChecked}
                        aria-label={`Select ${thread.subject}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleCheck(thread.id);
                        }}
                        className={`flex h-4 w-4 items-center justify-center rounded border transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 ${
                          isChecked
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-300 bg-white text-transparent hover:border-slate-400'
                        }`}
                      >
                        <Check className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectThread(thread.id)}
                      className="min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-blue-600 rounded"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span
                          className={`truncate text-sm ${
                            thread.isUnread
                              ? 'font-semibold text-slate-900'
                              : 'font-medium text-slate-700'
                          }`}
                        >
                          {thread.senderName}
                        </span>
                        <span className="shrink-0 font-mono text-xs text-slate-500 tabular-nums">
                          {formatRelativeDate(thread.latestDateMs)}
                        </span>
                      </div>

                      <div
                        className={`mt-0.5 truncate text-sm ${
                          thread.isUnread
                            ? 'font-semibold text-slate-900'
                            : 'font-normal text-slate-800'
                        }`}
                      >
                        {thread.subject}
                      </div>

                      <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">
                        {thread.snippet}
                      </p>

                      {/* Zero-pill metadata line */}
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                        {thread.isUnread && (
                          <>
                            <span className="font-semibold text-blue-700">Unread</span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        {bucket === 'waiting' && (
                          <>
                            <span className="font-mono font-medium text-amber-700 tabular-nums">
                              Waiting {thread.waitingDays}d
                            </span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        {bucket === 'action' && thread.hasQuestionOrRequest && (
                          <>
                            <span className="font-medium text-red-700">Needs reply</span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span className="font-mono tabular-nums">
                          {thread.messageCount} {thread.messageCount === 1 ? 'msg' : 'msgs'}
                        </span>
                        {!thread.isInInbox && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Sent archive</span>
                          </>
                        )}
                      </div>
                    </button>

                    {/* Quick row actions */}
                    <div className="flex shrink-0 items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRequestToggleStar(thread);
                        }}
                        title={thread.isStarred ? 'Remove star' : 'Star thread'}
                        aria-label={thread.isStarred ? 'Remove star' : 'Star thread'}
                        className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-slate-200/70 ${
                          thread.isStarred ? 'text-amber-500' : 'text-slate-400 hover:text-slate-700'
                        }`}
                      >
                        <Star
                          className="h-3.5 w-3.5"
                          fill={thread.isStarred ? 'currentColor' : 'none'}
                        />
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRequestMarkRead([thread], thread.isUnread);
                        }}
                        title={thread.isUnread ? 'Mark as read' : 'Mark as unread'}
                        aria-label={thread.isUnread ? 'Mark as read' : 'Mark as unread'}
                        className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-700"
                      >
                        {thread.isUnread ? (
                          <MailOpen className="h-3.5 w-3.5" />
                        ) : (
                          <Mail className="h-3.5 w-3.5" />
                        )}
                      </button>

                      {thread.isInInbox && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRequestArchive([thread]);
                          }}
                          title="Archive thread"
                          aria-label="Archive thread"
                          className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-700"
                        >
                          <Archive className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

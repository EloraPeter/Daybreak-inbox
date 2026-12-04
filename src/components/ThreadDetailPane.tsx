import { useEffect, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  Mail,
  MailOpen,
  Paperclip,
  Send,
  Sparkles,
  Star,
} from 'lucide-react';
import { assistWithThread } from '../lib/aiClient';
import {
  formatBytes,
  formatExactDateTime,
  getBucketMeta,
} from '../lib/formatters';
import { sanitizeHtmlForSandbox } from '../lib/gmailClient';
import {
  GmailThreadDetail,
  GmailThreadSummary,
  TriageBucket,
} from '../types/gmail';
import { ThreadAssistResult } from '../types/workspace';

interface ThreadDetailPaneProps {
  thread: GmailThreadSummary | null;
  detail: GmailThreadDetail | null;
  isLoadingDetail: boolean;
  detailError: string | null;
  onBackMobile: () => void;
  onMoveBucket: (threadId: string, targetBucket: TriageBucket) => void;
  onRequestArchive: (thread: GmailThreadSummary) => void;
  onRequestMarkRead: (thread: GmailThreadSummary, markRead: boolean) => void;
  onRequestToggleStar: (thread: GmailThreadSummary) => void;
  onRequestSendReply: (params: {
    thread: GmailThreadSummary;
    to: string;
    subject: string;
    body: string;
    inReplyTo?: string;
    references?: string;
  }) => void;
  replyTextareaRef: React.RefObject<HTMLTextAreaElement | null>;
}

export function ThreadDetailPane({
  thread,
  detail,
  isLoadingDetail,
  detailError,
  onBackMobile,
  onMoveBucket,
  onRequestArchive,
  onRequestMarkRead,
  onRequestToggleStar,
  onRequestSendReply,
  replyTextareaRef,
}: ThreadDetailPaneProps) {
  const [replyBody, setReplyBody] = useState('');
  const [renderMode, setRenderMode] = useState<'clean' | 'html'>('clean');
  const [aiTone, setAiTone] = useState<'concise' | 'warm' | 'followup'>('concise');
  const [isAssisting, setIsAssisting] = useState(false);
  const [aiResult, setAiResult] = useState<ThreadAssistResult | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    setReplyBody('');
    setRenderMode(thread?.bucket === 'fyi' ? 'html' : 'clean');
    setAiTone(thread?.bucket === 'waiting' ? 'followup' : 'concise');
    setAiResult(null);
    setAiError(null);
  }, [thread?.id, thread?.bucket]);

  if (!thread) {
    return (
      <section
        aria-label="Thread reading pane"
        className="flex h-full flex-col items-center justify-center bg-slate-50/50 px-8 text-center"
      >
        <div className="max-w-sm">
          <h3 className="text-base font-semibold text-slate-900">Select a thread to triage</h3>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-500">
            Choose any conversation from the queue to read full messages, generate an AI
            summary and reply draft, archive it, or send a follow-up.
          </p>
        </div>
      </section>
    );
  }

  const bucketMeta = getBucketMeta(thread.bucket);
  const messages = detail?.messages ?? [];
  const hasAnyHtml = messages.some((m) => Boolean(m.htmlBody));
  const replyTargetEmail = thread.replyToEmail || thread.senderEmail;

  const quickTemplates =
    thread.bucket === 'waiting'
      ? [
          {
            label: 'Gentle bump',
            text: `Hi ${thread.senderName.split(' ')[0] || 'there'},\n\nJust gently bumping this up in your inbox. Let me know if you need anything from my side to move this forward.\n\nBest,`,
          },
          {
            label: 'Check timeline',
            text: `Hi ${thread.senderName.split(' ')[0] || 'there'},\n\nChecking in on timing for next steps here when you have a moment.\n\nThanks,`,
          },
        ]
      : [
          {
            label: 'Acknowledge',
            text: `Hi ${thread.senderName.split(' ')[0] || 'there'},\n\nThanks for sending this over — received and reviewing now. I will follow up shortly.\n\nBest,`,
          },
          {
            label: 'Confirm',
            text: `Hi ${thread.senderName.split(' ')[0] || 'there'},\n\nLooks good to me — confirmed on my end.\n\nBest,`,
          },
        ];

  const handleAiAssist = async () => {
    setIsAssisting(true);
    setAiError(null);
    try {
      const condensed =
        messages.length > 0
          ? messages
              .slice(-5)
              .map(
                (m) =>
                  `From: ${m.isFromMe ? 'Me' : m.fromName} (${formatExactDateTime(m.dateMs)})\n${(
                    m.plainText || m.snippet
                  ).slice(0, 2200)}`
              )
              .join('\n---\n')
          : `${thread.senderName}: ${thread.snippet}`;

      const res = await assistWithThread({
        subject: thread.subject,
        senderName: thread.senderName,
        bucket: thread.bucket,
        tone: aiTone,
        messagesSummary: condensed,
      });
      setAiResult(res);
      if (res.draftReply) {
        setReplyBody(res.draftReply);
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to summarize thread.');
    } finally {
      setIsAssisting(false);
    }
  };

  const handleSubmitReply = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = replyBody.trim();
    if (!trimmed || !replyTargetEmail) return;

    const latestMsg = messages[messages.length - 1];
    onRequestSendReply({
      thread,
      to: replyTargetEmail,
      subject: thread.subject,
      body: trimmed,
      inReplyTo: latestMsg?.messageIdHeader || thread.latestMessageIdHeader,
      references: latestMsg?.referencesHeader || thread.referencesHeader,
    });
  };

  return (
    <section aria-label="Thread reading pane" className="flex h-full flex-col bg-white">
      <div className="border-b border-slate-200 px-5 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onBackMobile}
              className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 lg:hidden whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back</span>
            </button>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(['action', 'waiting', 'fyi'] as TriageBucket[]).map((target) => {
                const meta = getBucketMeta(target);
                const active = thread.bucket === target;
                return (
                  <button
                    key={target}
                    type="button"
                    onClick={() => onMoveBucket(thread.id, target)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {meta.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onRequestToggleStar(thread)}
              className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              <Star
                className={`h-3.5 w-3.5 ${thread.isStarred ? 'text-amber-500' : 'text-slate-400'}`}
                fill={thread.isStarred ? 'currentColor' : 'none'}
                aria-hidden="true"
              />
              <span>{thread.isStarred ? 'Starred' : 'Star'}</span>
            </button>

            <button
              type="button"
              onClick={() => onRequestMarkRead(thread, thread.isUnread)}
              className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              {thread.isUnread ? (
                <>
                  <MailOpen className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                  <span>Mark Read</span>
                </>
              ) : (
                <>
                  <Mail className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                  <span>Mark Unread</span>
                </>
              )}
            </button>

            {thread.isInInbox && (
              <button
                type="button"
                onClick={() => onRequestArchive(thread)}
                className="flex min-h-[36px] items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Archive</span>
              </button>
            )}
          </div>
        </div>

        <div className="mt-3.5 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold leading-snug text-slate-900 [text-wrap:balance]">
              {thread.subject}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className={`font-medium ${bucketMeta.accentTextClass}`}>
                {bucketMeta.label}
              </span>
              <span aria-hidden="true">·</span>
              <span>{thread.classificationReason}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {thread.messageCount} {thread.messageCount === 1 ? 'message' : 'messages'}
              </span>
            </div>
          </div>

          {hasAnyHtml && (
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setRenderMode('clean')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  renderMode === 'clean'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Clean Reader
              </button>
              <button
                type="button"
                onClick={() => setRenderMode('html')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  renderMode === 'html'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Original HTML
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Messages + AI summary scroll area */}
      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
        {/* AI Thread Assist Panel */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-blue-600" aria-hidden="true" />
              <span className="text-xs font-semibold text-slate-900">
                AI Thread Summary & Reply Draft
              </span>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={aiTone}
                onChange={(e) => setAiTone(e.target.value as 'concise' | 'warm' | 'followup')}
                aria-label="Reply tone"
                className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
              >
                <option value="concise">Tone: Concise</option>
                <option value="warm">Tone: Warm</option>
                <option value="followup">Tone: Follow-up</option>
              </select>

              <button
                type="button"
                onClick={handleAiAssist}
                disabled={isAssisting || isLoadingDetail}
                className="min-h-[32px] rounded-md bg-blue-600 px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {isAssisting ? 'Drafting...' : 'Summarize & Draft'}
              </button>
            </div>
          </div>

          {aiError && (
            <p className="mt-2.5 text-xs text-red-700" role="alert">
              {aiError}
            </p>
          )}

          {aiResult && (
            <div className="mt-3 space-y-2 border-t border-slate-200 pt-3 text-sm text-slate-800">
              <p className="leading-relaxed">{aiResult.summary}</p>
              {aiResult.actionItems.length > 0 && (
                <ul className="list-disc space-y-1 pl-5 text-xs text-slate-700">
                  {aiResult.actionItems.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {isLoadingDetail ? (
          <div className="space-y-4 animate-pulse" aria-busy="true">
            <div className="rounded-xl border border-slate-200 p-5">
              <div className="flex justify-between">
                <div className="h-4 w-44 rounded bg-slate-200" />
                <div className="h-3.5 w-28 rounded bg-slate-100" />
              </div>
              <div className="mt-4 space-y-2">
                <div className="h-3.5 w-full rounded bg-slate-100" />
                <div className="h-3.5 w-5/6 rounded bg-slate-100" />
                <div className="h-3.5 w-2/3 rounded bg-slate-100" />
              </div>
            </div>
          </div>
        ) : detailError ? (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {detailError}
          </div>
        ) : (
          <div className="space-y-4">
            {messages.map((msg) => (
              <article key={msg.id} className="rounded-xl border border-slate-200 bg-white">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {msg.isFromMe ? 'You' : msg.fromName}
                      </span>
                      <span className="truncate font-mono text-xs text-slate-500">
                        {msg.fromEmail}
                      </span>
                    </div>
                    {msg.to && (
                      <div className="mt-0.5 truncate text-xs text-slate-500">
                        To: {msg.to}
                      </div>
                    )}
                  </div>

                  <time
                    dateTime={new Date(msg.dateMs).toISOString()}
                    className="shrink-0 font-mono text-xs text-slate-500 tabular-nums"
                  >
                    {formatExactDateTime(msg.dateMs)}
                  </time>
                </div>

                <div className="px-5 py-4">
                  {renderMode === 'html' && msg.htmlBody ? (
                    <iframe
                      title={`Email message from ${msg.fromName}`}
                      sandbox=""
                      referrerPolicy="no-referrer"
                      srcDoc={sanitizeHtmlForSandbox(msg.htmlBody)}
                      className="h-[360px] w-full rounded-lg border border-slate-200 bg-white"
                    />
                  ) : (
                    <div className="max-w-[72ch] whitespace-pre-wrap text-[15px] leading-relaxed text-slate-800">
                      {msg.plainText || msg.snippet}
                    </div>
                  )}

                  {msg.attachments.length > 0 && (
                    <div className="mt-4 border-t border-slate-100 pt-3">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600">
                        {msg.attachments.map((att, index) => (
                          <span
                            key={`${att.filename}-${index}`}
                            className="inline-flex items-center gap-1.5"
                          >
                            <Paperclip className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                            <span className="font-medium text-slate-800">{att.filename}</span>
                            <span className="font-mono text-slate-400 tabular-nums">
                              ({formatBytes(att.size)})
                            </span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Inline Quick Reply / Follow-up composer */}
      <form
        onSubmit={handleSubmitReply}
        className="border-t border-slate-200 bg-slate-50/70 px-5 py-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-slate-600">
            <span className="font-medium text-slate-900">
              {thread.bucket === 'waiting' ? 'Follow-up nudge to ' : 'Reply to '}
            </span>
            <span className="font-mono">{replyTargetEmail}</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {quickTemplates.map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                onClick={() => setReplyBody(tpl.text)}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0"
              >
                {tpl.label}
              </button>
            ))}
          </div>
        </div>

        <textarea
          ref={replyTextareaRef}
          rows={3}
          value={replyBody}
          onChange={(e) => setReplyBody(e.target.value)}
          placeholder={
            thread.bucket === 'waiting'
              ? 'Write a quick follow-up nudge...'
              : 'Write a quick reply to clear this thread...'
          }
          className="mt-2.5 w-full resize-y rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
        />

        <div className="mt-2.5 flex items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            You will confirm recipient and message before sending.
          </span>
          <button
            type="submit"
            disabled={!replyBody.trim() || !replyTargetEmail}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Review & Send</span>
          </button>
        </div>
      </form>
    </section>
  );
}

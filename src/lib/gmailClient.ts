import {
  GmailAttachment,
  GmailMessageDetail,
  GmailThreadDetail,
  GmailThreadSummary,
  TimeWindow,
  TriageBucket,
} from '../types/gmail';

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

export class GmailAuthError extends Error {
  constructor(message = 'Your Gmail session expired. Please sign in again.') {
    super(message);
    this.name = 'GmailAuthError';
  }
}

interface RawHeader {
  name?: string;
  value?: string;
}

interface RawMessagePart {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: RawHeader[];
  body?: {
    size?: number;
    data?: string;
    attachmentId?: string;
  };
  parts?: RawMessagePart[];
}

interface RawMessage {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: RawMessagePart;
}

interface RawThread {
  id: string;
  messages?: RawMessage[];
}

async function gmailFetch<T>(
  path: string,
  accessToken: string,
  init?: RequestInit
): Promise<T> {
  const response = await fetch(`${GMAIL_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (response.status === 401) {
    throw new GmailAuthError();
  }

  if (!response.ok) {
    let detail = `Gmail API error (${response.status})`;
    try {
      const errBody = (await response.json()) as { error?: { message?: string } };
      if (errBody?.error?.message) {
        detail = errBody.error.message;
      }
    } catch {
      // ignore json parse failure
    }
    throw new Error(detail);
  }

  if (response.status === 204) {
    return {} as T;
  }

  return (await response.json()) as T;
}

function decodeHtmlEntities(input: string): string {
  if (!input) return '';
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function decodeBase64Url(base64Url: string): string {
  if (!base64Url) return '';
  const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

function encodeBase64UrlUtf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function getHeader(headers: RawHeader[] | undefined, targetName: string): string {
  if (!headers) return '';
  const lower = targetName.toLowerCase();
  const match = headers.find((h) => h.name?.toLowerCase() === lower);
  return match?.value?.trim() ?? '';
}

function parseAddress(raw: string): { name: string; email: string } {
  if (!raw) return { name: 'Unknown', email: '' };
  const angleMatch = raw.match(/^(?:"?([^"]*)"?\s*)?<([^>]+)>/);
  if (angleMatch) {
    const email = angleMatch[2].trim().toLowerCase();
    const rawName = angleMatch[1]?.trim().replace(/^"|"$/g, '');
    return {
      name: rawName || email.split('@')[0] || email,
      email,
    };
  }
  const email = raw.trim().toLowerCase();
  return {
    name: email.split('@')[0] || email,
    email,
  };
}

function isAutomatedSender(email: string): boolean {
  const lower = email.toLowerCase();
  const local = lower.split('@')[0] ?? '';
  const domain = lower.split('@')[1] ?? '';

  const automatedLocalPatterns = [
    'noreply',
    'no-reply',
    'donotreply',
    'do-not-reply',
    'newsletter',
    'newsletters',
    'digest',
    'updates',
    'notification',
    'notifications',
    'mailer',
    'bulletin',
    'automated',
    'marketing',
    'promo',
    'promotions',
    'receipt',
    'receipts',
    'billing',
    'editorial',
    'hello',
    'info',
    'team',
  ];

  const automatedDomains = [
    'substack.com',
    'beehiiv.com',
    'mailchimp.com',
    'convertkit.com',
    'ghost.io',
    'medium.com',
    'buttondown.email',
    'revue.email',
    'campaign-archive.com',
    'github.com',
    'linear.app',
    'notifications.google.com',
  ];

  if (automatedDomains.some((d) => domain === d || domain.endsWith(`.${d}`))) {
    return true;
  }

  return automatedLocalPatterns.some(
    (pattern) => local === pattern || local.startsWith(`${pattern}+`) || local.startsWith(`${pattern}.`)
  );
}

function detectActionLanguage(subject: string, snippet: string): boolean {
  const combined = `${subject} ${snippet}`.toLowerCase();
  if (combined.includes('?')) return true;
  const keywords = [
    'please review',
    'let me know',
    'can you',
    'could you',
    'would you',
    'approve',
    'approval',
    'confirm',
    'deadline',
    'urgent',
    'action required',
    'follow up',
    'follow-up',
    'thoughts',
    'feedback',
    'sign off',
    'rsvp',
    'invoice',
    'due ',
  ];
  return keywords.some((kw) => combined.includes(kw));
}

function classifyThread(
  rawThread: RawThread,
  userEmail: string
): GmailThreadSummary | null {
  const messages = rawThread.messages ?? [];
  if (messages.length === 0) return null;

  const normalizedUserEmail = userEmail.trim().toLowerCase();
  const firstMsg = messages[0];
  const lastMsg = messages[messages.length - 1];

  const firstHeaders = firstMsg.payload?.headers;
  const lastHeaders = lastMsg.payload?.headers;

  const subject =
    decodeHtmlEntities(getHeader(lastHeaders, 'Subject') || getHeader(firstHeaders, 'Subject')) ||
    '(No subject)';
  const snippet = decodeHtmlEntities(lastMsg.snippet ?? firstMsg.snippet ?? '');

  const lastFrom = parseAddress(getHeader(lastHeaders, 'From'));
  const lastReplyTo = parseAddress(getHeader(lastHeaders, 'Reply-To'));
  const lastTo = getHeader(lastHeaders, 'To');
  const lastDateMs = Number(lastMsg.internalDate ?? Date.now());

  const allLabels = new Set<string>();
  for (const m of messages) {
    for (const lbl of m.labelIds ?? []) {
      allLabels.add(lbl);
    }
  }

  const isInInbox = allLabels.has('INBOX');
  const isUnread = messages.some((m) => m.labelIds?.includes('UNREAD'));
  const isStarred = messages.some((m) => m.labelIds?.includes('STARRED'));
  const isImportant = messages.some((m) => m.labelIds?.includes('IMPORTANT'));

  const isMessageFromMe = (msg: RawMessage): boolean => {
    const fromEmail = parseAddress(getHeader(msg.payload?.headers, 'From')).email;
    if (normalizedUserEmail && fromEmail === normalizedUserEmail) return true;
    return Boolean(msg.labelIds?.includes('SENT') && !msg.labelIds?.includes('INBOX'));
  };

  const lastMessageFromMe = isMessageFromMe(lastMsg);
  const userParticipated = messages.some(isMessageFromMe);

  // Check newsletter / automated signals across thread headers and Gmail categories
  const hasListUnsubscribe = messages.some((m) =>
    Boolean(getHeader(m.payload?.headers, 'List-Unsubscribe'))
  );
  const precedence = getHeader(lastHeaders, 'Precedence').toLowerCase();
  const autoSubmitted = getHeader(lastHeaders, 'Auto-Submitted').toLowerCase();
  const hasBulkPrecedence = precedence === 'bulk' || precedence === 'list' || precedence === 'junk';
  const hasAutoSubmitted = Boolean(autoSubmitted && autoSubmitted !== 'no');
  const hasCategoryPromoOrUpdates =
    allLabels.has('CATEGORY_PROMOTIONS') ||
    allLabels.has('CATEGORY_UPDATES') ||
    allLabels.has('CATEGORY_FORUMS') ||
    allLabels.has('CATEGORY_SOCIAL');

  const senderAutomated = isAutomatedSender(lastFrom.email);

  const isNewsletter =
    !userParticipated &&
    (hasListUnsubscribe ||
      hasBulkPrecedence ||
      hasAutoSubmitted ||
      hasCategoryPromoOrUpdates ||
      senderAutomated);

  const nowMs = Date.now();
  const waitingDays = Math.max(0, Math.floor((nowMs - lastDateMs) / (1000 * 60 * 60 * 24)));
  const hasQuestionOrRequest = detectActionLanguage(subject, snippet);

  // Determine bucket + human-readable classification reason
  let bucket: TriageBucket;
  let classificationReason: string;

  if (lastMessageFromMe) {
    bucket = 'waiting';
    const recipientParsed = parseAddress(lastTo.split(',')[0] ?? '');
    const recipientLabel = recipientParsed.name || recipientParsed.email || 'recipient';
    if (waitingDays === 0) {
      classificationReason = `You sent the last reply to ${recipientLabel} today`;
    } else if (waitingDays === 1) {
      classificationReason = `Waiting 1 day since your reply to ${recipientLabel}`;
    } else {
      classificationReason = `Waiting ${waitingDays} days since your reply to ${recipientLabel}`;
    }
  } else if (isNewsletter) {
    bucket = 'fyi';
    if (hasListUnsubscribe) {
      classificationReason = 'Newsletter with unsubscribe header';
    } else if (allLabels.has('CATEGORY_PROMOTIONS')) {
      classificationReason = 'Gmail Promotions feed';
    } else if (allLabels.has('CATEGORY_UPDATES')) {
      classificationReason = 'Automated update or digest';
    } else if (hasBulkPrecedence || hasAutoSubmitted) {
      classificationReason = 'Bulk or automated mailing list';
    } else {
      classificationReason = 'Automated sender notification';
    }
  } else {
    bucket = 'action';
    if (isUnread && hasQuestionOrRequest) {
      classificationReason = `Unread request from ${lastFrom.name}`;
    } else if (hasQuestionOrRequest) {
      classificationReason = `Direct question or request from ${lastFrom.name}`;
    } else if (isUnread) {
      classificationReason = `Unread thread from ${lastFrom.name}`;
    } else if (userParticipated) {
      classificationReason = `${lastFrom.name} replied to your thread`;
    } else {
      classificationReason = `Direct message from ${lastFrom.name}`;
    }
  }

  // Pick display counterparty: if last message was from user, show the primary recipient so user recognizes who they are waiting on
  let displaySenderName = lastFrom.name;
  let displaySenderEmail = lastFrom.email;
  if (lastMessageFromMe) {
    const firstNonMe = messages.find((m) => !isMessageFromMe(m));
    if (firstNonMe) {
      const parsed = parseAddress(getHeader(firstNonMe.payload?.headers, 'From'));
      displaySenderName = parsed.name;
      displaySenderEmail = parsed.email;
    } else if (lastTo) {
      const parsedTo = parseAddress(lastTo.split(',')[0] ?? '');
      displaySenderName = parsedTo.name;
      displaySenderEmail = parsedTo.email;
    }
  }

  const participants = Array.from(
    new Set(
      messages
        .map((m) => parseAddress(getHeader(m.payload?.headers, 'From')).name)
        .filter(Boolean)
    )
  );

  return {
    id: rawThread.id,
    subject,
    snippet,
    senderName: displaySenderName,
    senderEmail: displaySenderEmail,
    replyToEmail: lastReplyTo.email || displaySenderEmail,
    participantsSummary: participants.join(', '),
    latestDateMs: lastDateMs,
    messageCount: messages.length,
    isUnread,
    isStarred,
    isImportant,
    isInInbox,
    lastMessageFromMe,
    waitingDays,
    hasQuestionOrRequest,
    isNewsletter,
    bucket,
    classificationReason,
    labelIds: Array.from(allLabels),
    latestMessageIdHeader: getHeader(lastHeaders, 'Message-ID') || getHeader(lastHeaders, 'Message-Id'),
    referencesHeader: getHeader(lastHeaders, 'References'),
  };
}

export async function fetchUserProfile(accessToken: string): Promise<{ emailAddress: string }> {
  return gmailFetch<{ emailAddress: string }>('/profile', accessToken);
}

export async function fetchTriageThreads(
  accessToken: string,
  userEmail: string,
  window: TimeWindow
): Promise<GmailThreadSummary[]> {
  const inboxQuery = encodeURIComponent(`in:inbox -in:trash -in:spam newer_than:${window}`);
  const sentQuery = encodeURIComponent(`in:sent -in:inbox -in:trash -in:spam newer_than:${window}`);

  const [inboxRes, sentRes] = await Promise.all([
    gmailFetch<{ threads?: Array<{ id: string }> }>(
      `/threads?q=${inboxQuery}&maxResults=40`,
      accessToken
    ),
    gmailFetch<{ threads?: Array<{ id: string }> }>(
      `/threads?q=${sentQuery}&maxResults=20`,
      accessToken
    ),
  ]);

  const uniqueIds: string[] = [];
  const seen = new Set<string>();
  for (const item of [...(inboxRes.threads ?? []), ...(sentRes.threads ?? [])]) {
    if (item.id && !seen.has(item.id)) {
      seen.add(item.id);
      uniqueIds.push(item.id);
    }
  }

  if (uniqueIds.length === 0) {
    return [];
  }

  const metadataHeaderParams = [
    'From',
    'To',
    'Cc',
    'Subject',
    'Date',
    'Message-ID',
    'References',
    'List-Unsubscribe',
    'Precedence',
    'Auto-Submitted',
    'Reply-To',
  ]
    .map((h) => `metadataHeaders=${encodeURIComponent(h)}`)
    .join('&');

  const results: GmailThreadSummary[] = [];
  const batchSize = 8;

  for (let i = 0; i < uniqueIds.length; i += batchSize) {
    const chunk = uniqueIds.slice(i, i + batchSize);
    const settled = await Promise.allSettled(
      chunk.map((id) =>
        gmailFetch<RawThread>(
          `/threads/${encodeURIComponent(id)}?format=metadata&${metadataHeaderParams}`,
          accessToken
        )
      )
    );

    for (const outcome of settled) {
      if (outcome.status === 'rejected') {
        if (outcome.reason instanceof GmailAuthError) {
          throw outcome.reason;
        }
        continue;
      }
      const classified = classifyThread(outcome.value, userEmail);
      if (classified) {
        // Keep waiting threads from Sent or Inbox, and only Inbox threads for Action/FYI
        if (classified.bucket === 'waiting' || classified.isInInbox) {
          results.push(classified);
        }
      }
    }
  }

  return results;
}

function extractBodyAndAttachments(part: RawMessagePart | undefined): {
  plainText: string;
  htmlBody: string;
  attachments: GmailAttachment[];
} {
  let plainText = '';
  let htmlBody = '';
  const attachments: GmailAttachment[] = [];

  const walk = (node: RawMessagePart | undefined) => {
    if (!node) return;
    const mime = (node.mimeType ?? '').toLowerCase();

    if (node.filename && node.filename.trim().length > 0) {
      attachments.push({
        filename: node.filename.trim(),
        mimeType: mime || 'application/octet-stream',
        size: node.body?.size ?? 0,
      });
    } else if (mime === 'text/plain' && node.body?.data) {
      const decoded = decodeBase64Url(node.body.data);
      plainText = plainText ? `${plainText}\n\n${decoded}` : decoded;
    } else if (mime === 'text/html' && node.body?.data) {
      const decoded = decodeBase64Url(node.body.data);
      htmlBody = htmlBody ? `${htmlBody}\n${decoded}` : decoded;
    }

    if (node.parts) {
      for (const child of node.parts) {
        walk(child);
      }
    }
  };

  walk(part);
  return { plainText, htmlBody, attachments };
}

function htmlToReadableText(html: string): string {
  if (!html) return '';
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    doc.querySelectorAll('script, style, noscript, head').forEach((el) => el.remove());
    const text = doc.body?.textContent ?? '';
    return text
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  } catch {
    return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
}

export function sanitizeHtmlForSandbox(html: string): string {
  const withoutScripts = html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, 'blocked:');

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="script-src 'none';" />
<style>
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-size: 14px;
    line-height: 1.6;
    color: #1e293b;
    margin: 0;
    padding: 16px;
    background: #ffffff;
    overflow-wrap: anywhere;
  }
  img { max-width: 100%; height: auto; }
  table { max-width: 100%; }
  a { color: #2563eb; }
  blockquote {
    margin: 12px 0;
    padding-left: 12px;
    border-left: 1px solid #cbd5e1;
    color: #475569;
  }
</style>
</head>
<body>${withoutScripts}</body>
</html>`;
}

export async function fetchThreadDetail(
  accessToken: string,
  threadId: string,
  userEmail: string
): Promise<GmailThreadDetail> {
  const raw = await gmailFetch<RawThread>(
    `/threads/${encodeURIComponent(threadId)}?format=full`,
    accessToken
  );

  const normalizedUserEmail = userEmail.trim().toLowerCase();
  const rawMessages = raw.messages ?? [];

  const messages: GmailMessageDetail[] = rawMessages.map((m) => {
    const headers = m.payload?.headers;
    const fromParsed = parseAddress(getHeader(headers, 'From'));
    const to = getHeader(headers, 'To');
    const cc = getHeader(headers, 'Cc');
    const subject = decodeHtmlEntities(getHeader(headers, 'Subject')) || '(No subject)';
    const { plainText, htmlBody, attachments } = extractBodyAndAttachments(m.payload);

    const cleanPlain =
      plainText.trim() || (htmlBody ? htmlToReadableText(htmlBody) : decodeHtmlEntities(m.snippet ?? ''));

    const isFromMe =
      (normalizedUserEmail && fromParsed.email === normalizedUserEmail) ||
      Boolean(m.labelIds?.includes('SENT') && !m.labelIds?.includes('INBOX'));

    return {
      id: m.id,
      threadId: m.threadId,
      fromName: fromParsed.name,
      fromEmail: fromParsed.email,
      to,
      cc,
      subject,
      dateMs: Number(m.internalDate ?? Date.now()),
      snippet: decodeHtmlEntities(m.snippet ?? ''),
      isFromMe,
      isUnread: Boolean(m.labelIds?.includes('UNREAD')),
      plainText: cleanPlain,
      htmlBody,
      attachments,
      messageIdHeader: getHeader(headers, 'Message-ID') || getHeader(headers, 'Message-Id'),
      referencesHeader: getHeader(headers, 'References'),
    };
  });

  return {
    id: raw.id,
    subject: messages[messages.length - 1]?.subject || messages[0]?.subject || '(No subject)',
    messages,
  };
}

export async function archiveThreads(accessToken: string, threadIds: string[]): Promise<void> {
  await Promise.all(
    threadIds.map((id) =>
      gmailFetch(`/threads/${encodeURIComponent(id)}/modify`, accessToken, {
        method: 'POST',
        body: JSON.stringify({ removeLabelIds: ['INBOX'] }),
      })
    )
  );
}

export async function markThreadsReadState(
  accessToken: string,
  threadIds: string[],
  markRead: boolean
): Promise<void> {
  const payload = markRead ? { removeLabelIds: ['UNREAD'] } : { addLabelIds: ['UNREAD'] };
  await Promise.all(
    threadIds.map((id) =>
      gmailFetch(`/threads/${encodeURIComponent(id)}/modify`, accessToken, {
        method: 'POST',
        body: JSON.stringify(payload),
      })
    )
  );
}

export async function setThreadStarred(
  accessToken: string,
  threadId: string,
  starred: boolean
): Promise<void> {
  const payload = starred ? { addLabelIds: ['STARRED'] } : { removeLabelIds: ['STARRED'] };
  await gmailFetch(`/threads/${encodeURIComponent(threadId)}/modify`, accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

function encodeRfc2047Header(value: string): string {
  // Encode non-ASCII header text safely
  if (/^[\x20-\x7E]*$/.test(value)) {
    return value;
  }
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

export async function sendThreadReply(
  accessToken: string,
  params: {
    threadId: string;
    to: string;
    subject: string;
    body: string;
    inReplyTo?: string;
    references?: string;
  }
): Promise<void> {
  const replySubject = /^re:/i.test(params.subject.trim())
    ? params.subject.trim()
    : `Re: ${params.subject.trim()}`;

  const lines: string[] = [
    `To: ${params.to}`,
    `Subject: ${encodeRfc2047Header(replySubject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
  ];

  if (params.inReplyTo) {
    lines.push(`In-Reply-To: ${params.inReplyTo}`);
  }
  const refs = [params.references, params.inReplyTo].filter(Boolean).join(' ').trim();
  if (refs) {
    lines.push(`References: ${refs}`);
  }

  lines.push('', params.body);

  const rawMime = lines.join('\r\n');
  const raw = encodeBase64UrlUtf8(rawMime);

  await gmailFetch('/messages/send', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      raw,
      threadId: params.threadId,
    }),
  });
}

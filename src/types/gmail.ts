export type TriageBucket = 'action' | 'waiting' | 'fyi';

export type TimeWindow = '7d' | '14d' | '30d';

export type SortOrder = 'priority' | 'newest' | 'oldest';

export interface GmailThreadSummary {
  id: string;
  subject: string;
  snippet: string;
  senderName: string;
  senderEmail: string;
  replyToEmail: string;
  participantsSummary: string;
  latestDateMs: number;
  messageCount: number;
  isUnread: boolean;
  isStarred: boolean;
  isImportant: boolean;
  isInInbox: boolean;
  lastMessageFromMe: boolean;
  waitingDays: number;
  hasQuestionOrRequest: boolean;
  isNewsletter: boolean;
  bucket: TriageBucket;
  classificationReason: string;
  labelIds: string[];
  latestMessageIdHeader: string;
  referencesHeader: string;
}

export interface GmailAttachment {
  filename: string;
  mimeType: string;
  size: number;
}

export interface GmailMessageDetail {
  id: string;
  threadId: string;
  fromName: string;
  fromEmail: string;
  to: string;
  cc: string;
  subject: string;
  dateMs: number;
  snippet: string;
  isFromMe: boolean;
  isUnread: boolean;
  plainText: string;
  htmlBody: string;
  attachments: GmailAttachment[];
  messageIdHeader: string;
  referencesHeader: string;
}

export interface GmailThreadDetail {
  id: string;
  subject: string;
  messages: GmailMessageDetail[];
}

export interface PendingConfirmation {
  id: string;
  title: string;
  description: string;
  confirmLabel: string;
  variant: 'primary' | 'danger';
  affectedItems?: Array<{ id: string; title: string; subtitle?: string }>;
  replyPreview?: {
    to: string;
    subject: string;
    body: string;
  };
  onConfirm: () => Promise<void>;
}

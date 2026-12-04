import { useEffect } from 'react';
import { AlertTriangle, Send, X } from 'lucide-react';
import { PendingConfirmation } from '../types/gmail';

interface ConfirmActionModalProps {
  pending: PendingConfirmation | null;
  isSubmitting: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function ConfirmActionModal({
  pending,
  isSubmitting,
  onClose,
  onConfirm,
}: ConfirmActionModalProps) {
  useEffect(() => {
    if (!pending) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pending, isSubmitting, onClose]);

  if (!pending) return null;

  const isDanger = pending.variant === 'danger';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                isDanger
                  ? 'border-red-200 bg-red-50 text-red-700'
                  : 'border-blue-200 bg-blue-50 text-blue-700'
              }`}
            >
              {pending.replyPreview ? (
                <Send className="h-4 w-4" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              )}
            </div>
            <div>
              <h2
                id="confirm-modal-title"
                className="text-base font-semibold text-slate-900"
              >
                {pending.title}
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">
                {pending.description}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close confirmation dialog"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {pending.affectedItems && pending.affectedItems.length > 0 && (
          <div className="mt-4 max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 divide-y divide-slate-200">
            {pending.affectedItems.slice(0, 8).map((item) => (
              <div key={item.id} className="px-3.5 py-2.5 text-sm">
                <div className="truncate font-medium text-slate-900">{item.title}</div>
                {item.subtitle && (
                  <div className="truncate text-xs text-slate-500">{item.subtitle}</div>
                )}
              </div>
            ))}
            {pending.affectedItems.length > 8 && (
              <div className="px-3.5 py-2 text-xs font-medium text-slate-600 tabular-nums">
                + {pending.affectedItems.length - 8} more threads
              </div>
            )}
          </div>
        )}

        {pending.replyPreview && (
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm">
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <span className="font-medium text-slate-900">To:</span>
              <span className="truncate">{pending.replyPreview.to}</span>
            </div>
            <div className="mt-1 flex items-center gap-2 text-xs text-slate-600">
              <span className="font-medium text-slate-900">Subject:</span>
              <span className="truncate">{pending.replyPreview.subject}</span>
            </div>
            <div className="mt-2.5 border-t border-slate-200 pt-2.5 text-sm whitespace-pre-wrap text-slate-800 max-h-40 overflow-y-auto">
              {pending.replyPreview.body}
            </div>
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isSubmitting}
            className={`min-h-[40px] rounded-lg px-4 py-2 text-sm font-medium text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60 whitespace-nowrap shrink-0 ${
              isDanger
                ? 'bg-red-600 hover:bg-red-700 focus-visible:outline-red-600'
                : 'bg-blue-600 hover:bg-blue-700 focus-visible:outline-blue-600'
            }`}
          >
            {isSubmitting ? 'Applying...' : pending.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

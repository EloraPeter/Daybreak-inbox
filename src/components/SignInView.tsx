import { useState } from 'react';
import {
  Activity,
  ArrowRight,
  Bell,
  CheckSquare,
  Mail,
  Sparkles,
} from 'lucide-react';

interface SignInViewProps {
  onSignIn: () => Promise<void>;
  isLoggingIn: boolean;
  errorMessage: string | null;
  hasExpiredSession: boolean;
  userEmailHint?: string | null;
}

function GoogleLogoSvg() {
  return (
    <svg
      version="1.1"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      style={{ display: 'block' }}
      aria-hidden="true"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
      <path fill="none" d="M0 0h48v48H0z" />
    </svg>
  );
}

export function SignInView({
  onSignIn,
  isLoggingIn,
  errorMessage,
  hasExpiredSession,
  userEmailHint,
}: SignInViewProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
          <a
            href="#top"
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Daybreak Inbox
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#triage" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Email Triage
            </a>
            <a href="#alarms" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Calendar Alarms
            </a>
            <a href="#planner" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Tasks & Notes
            </a>
            <a href="#health" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Health & AI
            </a>
          </nav>

          <button
            type="button"
            onClick={onSignIn}
            disabled={isLoggingIn}
            className="min-h-[40px] rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {isLoggingIn ? 'Connecting...' : 'Connect Google'}
          </button>
        </div>
      </header>

      <main id="top" className="flex-1">
        <section className="mx-auto max-w-6xl px-6 py-12 lg:py-16">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between gap-8">
              <div>
                <p className="text-sm font-medium text-blue-700">
                  Unified Google Workspace · Live Event Alarms · AI Daily Brief
                </p>
                <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl lg:text-[42px] lg:leading-[1.12] [text-wrap:balance]">
                  Your morning emails, calendar alarms, tasks, notes, and health in one calm workspace.
                </h1>
                <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-600">
                  Connect your Google account to triage Gmail into Action Needed, Waiting on
                  Reply, and FYI queues, hear live alarms before Calendar events and reminders,
                  manage Google Tasks and notes, and track work hours, screen time, exercise,
                  and cycle rhythm with Gemini AI.
                </p>

                {hasExpiredSession && (
                  <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                    {userEmailHint
                      ? `Signed in as ${userEmailHint}. Reconnect Google below to grant updated Calendar & Tasks permissions and load your workspace.`
                      : 'Your Google session needs a fresh sign-in to load your workspace.'}
                  </div>
                )}

                {errorMessage && (
                  <div
                    role="alert"
                    className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
                  >
                    {errorMessage}
                  </div>
                )}

                <div className="mt-7 flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={onSignIn}
                    disabled={isLoggingIn}
                    className="gsi-material-button"
                  >
                    <div className="gsi-material-button-content-wrapper">
                      <div className="gsi-material-button-icon">
                        <GoogleLogoSvg />
                      </div>
                      <span className="gsi-material-button-contents">
                        {isLoggingIn ? 'Signing in with Google...' : 'Sign in with Google'}
                      </span>
                    </div>
                  </button>
                  <span className="text-xs text-slate-500">
                    Gmail, Calendar, Tasks, Notes, Alarms & Health
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-6 sm:grid-cols-2">
                <div id="triage">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <Mail className="h-4 w-4 text-red-600" aria-hidden="true" />
                    <span>Gmail Triage & AI Drafts</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Group threads automatically and generate tone-matched reply drafts.
                  </p>
                </div>

                <div id="alarms">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <Bell className="h-4 w-4 text-amber-600" aria-hidden="true" />
                    <span>Live Calendar & Break Alarms</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Audible chimes and alerts ahead of Calendar meetings and reminders.
                  </p>
                </div>

                <div id="planner">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <CheckSquare className="h-4 w-4 text-blue-600" aria-hidden="true" />
                    <span>Google Tasks, Reminders & Notes</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Sync tasks with Google and keep pinned notes and recurring reminders.
                  </p>
                </div>

                <div id="health">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <Activity className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                    <span>Health Rhythm & AI Coach</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Track work timer, screen time, workouts, hydration, and optional cycle phase.
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full overflow-hidden rounded-xl border border-slate-200 bg-white">
                {!imgError ? (
                  <img
                    src="/src/assets/images/morning_triage_desk_1795858621404.jpg"
                    alt="Minimalist morning desk with laptop, notebook, and coffee beside a bright window"
                    referrerPolicy="no-referrer"
                    onError={() => setImgError(true)}
                    className="h-72 w-full object-cover lg:h-full"
                  />
                ) : (
                  <div className="flex h-72 w-full flex-col justify-between bg-slate-100 p-8 lg:h-full">
                    <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                      <Sparkles className="h-4 w-4 text-blue-600" aria-hidden="true" />
                      <span>Daybreak Command Center</span>
                    </div>
                    <div className="space-y-4">
                      <div className="flex items-center justify-between border-b border-slate-200 pb-3 text-sm">
                        <span className="font-medium text-slate-900">01. AI Morning Brief</span>
                        <ArrowRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
                      </div>
                      <div className="flex items-center justify-between border-b border-slate-200 pb-3 text-sm">
                        <span className="font-medium text-slate-900">02. Triage Action & Reply Queues</span>
                        <ArrowRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-medium text-slate-900">03. Track Alarms & Daily Health</span>
                        <ArrowRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

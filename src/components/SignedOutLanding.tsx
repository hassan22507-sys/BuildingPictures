import { ArrowLeft, FileSpreadsheet, Presentation, ShieldCheck } from 'lucide-react';
import { GoogleSignInButton } from './GoogleSignInButton';

interface SignedOutLandingProps {
  onSignIn: () => void;
  onBackToPublic: () => void;
  isSigningIn: boolean;
  notice: string | null;
}

export function SignedOutLanding({
  onSignIn,
  onBackToPublic,
  isSigningIn,
  notice,
}: SignedOutLandingProps) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-8 px-6">
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-[var(--font-display)]">
            BuildingPictures
          </span>
          <button
            type="button"
            onClick={onBackToPublic}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-slate-500 shrink-0" aria-hidden="true" />
            <span>Back to Public Form</span>
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-8">
          <div className="flex h-11 w-11 items-center justify-center rounded-md bg-slate-100 text-slate-800">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>

          <p className="mt-5 text-xs font-semibold text-blue-700">
            Owner Admin Access Only
          </p>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900">
            Sign in to manage entries &amp; generate slides
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
            Post Offices do not need to sign in to upload building photos. Google Sign-In is
            strictly for you (<span className="font-mono text-xs text-slate-900">hassan22507@gmail.com</span>)
            to review the <span className="font-mono text-xs text-slate-900">BuildingPictures</span>{' '}
            Google Sheet, link the public form, and generate Google Slides decks.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <GoogleSignInButton
              onClick={onSignIn}
              disabled={isSigningIn}
              label={isSigningIn ? 'Signing in…' : 'Sign in with Google'}
            />
          </div>

          {notice && (
            <div
              className="mt-5 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
              role="alert"
            >
              {notice}
            </div>
          )}

          <div className="mt-8 grid gap-4 border-t border-slate-200 pt-6 sm:grid-cols-2">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <FileSpreadsheet className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                <span>Manage Sheet &amp; Drive</span>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                View, edit, or remove rows from BuildingPictures.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <Presentation className="h-4 w-4 text-amber-700 shrink-0" aria-hidden="true" />
                <span>One-Click Slides</span>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Generate widescreen slides with all entry photos.
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

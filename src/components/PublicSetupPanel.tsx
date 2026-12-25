import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import { APPS_SCRIPT_CODE } from '../lib/appsScriptTemplate';

interface PublicSetupPanelProps {
  sheetUrl?: string;
}

export function PublicSetupPanel({ sheetUrl }: PublicSetupPanelProps) {
  const [status, setStatus] = useState<'loading' | 'connected' | 'missing' | 'invalid'>('loading');
  const [copied, setCopied] = useState(false);

  const checkStatus = async () => {
    setStatus('loading');
    try {
      const res = await fetch('/api/intake/status');
      const data = (await res.json()) as { configured?: boolean; invalidFormat?: boolean };
      if (data.configured) {
        setStatus('connected');
      } else if (data.invalidFormat) {
        setStatus('invalid');
      } else {
        setStatus('missing');
      }
    } catch {
      setStatus('missing');
    }
  };

  useEffect(() => {
    void checkStatus();
  }, []);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_CODE);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback textarea selection if clipboard permission is blocked.
      const area = document.createElement('textarea');
      area.value = APPS_SCRIPT_CODE;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      document.body.removeChild(area);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  return (
    <div className="space-y-6">
      {/* Connection Status */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex items-start gap-3">
          {status === 'connected' ? (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-emerald-50 text-emerald-700">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            </div>
          ) : (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-amber-50 text-amber-700">
              <AlertCircle className="h-5 w-5" aria-hidden="true" />
            </div>
          )}
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              {status === 'connected' && 'Public Post Office form is connected'}
              {status === 'missing' && 'One-time setup needed to connect public uploads'}
              {status === 'invalid' && 'APPS_SCRIPT_URL format looks invalid'}
              {status === 'loading' && 'Checking connection…'}
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-600 max-w-2xl">
              {status === 'connected'
                ? 'Post Offices can submit photos without signing in with Google. Entries go straight to your BuildingPictures Google Sheet and Drive folder.'
                : 'Deploying this Apps Script under your own Google account lets Post Offices upload directly to your Drive and Sheet without sharing your password or requiring them to sign in.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void checkStatus()}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${status === 'loading' ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>Recheck Status</span>
        </button>
      </div>

      {/* 4-step instructions */}
      <div className="rounded-lg border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Google Sheet + Drive Direct Upload Setup
            </h3>
            <p className="mt-0.5 text-xs text-slate-600">
              Zero database · Zero passwords stored · Runs natively inside your Google account.
            </p>
          </div>

          {sheetUrl && (
            <a
              href={sheetUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap"
            >
              <span>Open BuildingPictures Sheet</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          )}
        </div>

        <ol className="grid gap-4 sm:grid-cols-2 text-xs leading-relaxed text-slate-700">
          <li className="rounded-md border border-slate-200 bg-slate-50 p-4">
            <p className="font-semibold text-slate-900">1. Open Apps Script</p>
            <p className="mt-1">
              Open your <span className="font-mono text-slate-900">BuildingPictures</span> Google
              Sheet, then click <strong>Extensions → Apps Script</strong>.
            </p>
          </li>
          <li className="rounded-md border border-slate-200 bg-slate-50 p-4">
            <p className="font-semibold text-slate-900">2. Paste the script below</p>
            <p className="mt-1">
              Replace everything in <span className="font-mono text-slate-900">Code.gs</span> with
              the copied script and click <strong>Save</strong>.
            </p>
          </li>
          <li className="rounded-md border border-slate-200 bg-slate-50 p-4">
            <p className="font-semibold text-slate-900">3. Deploy as Web app</p>
            <p className="mt-1">
              Click <strong>Deploy → New deployment → Web app</strong>. Set{' '}
              <strong>Execute as: Me</strong> and <strong>Who has access: Anyone</strong>, then
              click <strong>Deploy</strong>.
            </p>
          </li>
          <li className="rounded-md border border-slate-200 bg-slate-50 p-4">
            <p className="font-semibold text-slate-900">4. Save the Web app URL</p>
            <p className="mt-1">
              Copy the <span className="font-mono text-slate-900">https://script.google.com/macros/s/.../exec</span>{' '}
              URL and save it as <span className="font-mono font-semibold text-slate-900">APPS_SCRIPT_URL</span>{' '}
              in your app&apos;s <strong>Settings → Secrets</strong>.
            </p>
          </li>
        </ol>

        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="font-mono text-xs font-semibold text-slate-700">Code.gs</span>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy Apps Script Code</span>
                </>
              )}
            </button>
          </div>
          <pre className="max-h-96 overflow-auto rounded-md border border-slate-200 bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-slate-100">
            <code>{APPS_SCRIPT_CODE}</code>
          </pre>
        </div>
      </div>
    </div>
  );
}

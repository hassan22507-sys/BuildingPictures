import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Link2,
  Loader2,
  Lock,
  Send,
  Trash2,
} from 'lucide-react';
import { compressPhotoForUpload, formatBytes, type CompressedImage } from '../lib/imageUtils';
import { isValidHttpUrl } from '../lib/workspaceApi';

type PublicSlotState =
  | { kind: 'empty' }
  | { kind: 'upload'; data: CompressedImage }
  | { kind: 'url'; url: string };

interface PublicPostOfficeFormProps {
  onOpenAdmin: () => void;
}

interface SubmissionReceipt {
  poName: string;
  photoCount: number;
  rowNumber?: number;
  submittedAt: string;
}

export function PublicPostOfficeForm({ onOpenAdmin }: PublicPostOfficeFormProps) {
  const [poName, setPoName] = useState('');
  const [slots, setSlots] = useState<Record<'Pic1' | 'Pic2' | 'Pic3', PublicSlotState>>({
    Pic1: { kind: 'empty' },
    Pic2: { kind: 'empty' },
    Pic3: { kind: 'empty' },
  });
  const [slotModes, setSlotModes] = useState<Record<'Pic1' | 'Pic2' | 'Pic3', 'upload' | 'url'>>({
    Pic1: 'upload',
    Pic2: 'upload',
    Pic3: 'upload',
  });
  const [slotErrors, setSlotErrors] = useState<Partial<Record<'Pic1' | 'Pic2' | 'Pic3', string>>>({});
  const [processingSlot, setProcessingSlot] = useState<string | null>(null);

  const [isConfigured, setIsConfigured] = useState<boolean | null>(null);
  const [invalidFormat, setInvalidFormat] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<SubmissionReceipt | null>(null);

  const fileRefs = useRef<Record<'Pic1' | 'Pic2' | 'Pic3', HTMLInputElement | null>>({
    Pic1: null,
    Pic2: null,
    Pic3: null,
  });

  useEffect(() => {
    let active = true;
    fetch('/api/intake/status')
      .then((res) => res.json())
      .then((data: { configured?: boolean; invalidFormat?: boolean }) => {
        if (!active) return;
        setIsConfigured(Boolean(data.configured));
        setInvalidFormat(Boolean(data.invalidFormat));
      })
      .catch(() => {
        if (!active) return;
        setIsConfigured(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleFileSelect = async (slotKey: 'Pic1' | 'Pic2' | 'Pic3', file?: File) => {
    if (!file) return;
    setProcessingSlot(slotKey);
    setSlotErrors((prev) => ({ ...prev, [slotKey]: undefined }));
    setSubmitError(null);
    try {
      const compressed = await compressPhotoForUpload(file, slotKey);
      setSlots((prev) => ({ ...prev, [slotKey]: { kind: 'upload', data: compressed } }));
    } catch (err) {
      setSlotErrors((prev) => ({
        ...prev,
        [slotKey]: err instanceof Error ? err.message : 'Could not process image.',
      }));
    } finally {
      setProcessingSlot(null);
      const ref = fileRefs.current[slotKey];
      if (ref) ref.value = '';
    }
  };

  const handleReset = () => {
    setPoName('');
    setSlots({
      Pic1: { kind: 'empty' },
      Pic2: { kind: 'empty' },
      Pic3: { kind: 'empty' },
    });
    setSlotErrors({});
    setSubmitError(null);
    setReceipt(null);
  };

  const countFilledSlots = (): number =>
    (['Pic1', 'Pic2', 'Pic3'] as const).filter((k) => {
      const s = slots[k];
      if (s.kind === 'upload') return true;
      if (s.kind === 'url') return Boolean(s.url.trim());
      return false;
    }).length;

  const toApiSlot = (slot: PublicSlotState) => {
    if (slot.kind === 'upload') {
      return {
        kind: 'upload',
        mimeType: slot.data.mimeType,
        base64: slot.data.base64,
        fileName: slot.data.fileName,
      };
    }
    if (slot.kind === 'url' && slot.url.trim()) {
      return { kind: 'url', url: slot.url.trim() };
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const trimmedName = poName.trim();
    if (!trimmedName) {
      setSubmitError('Please enter your Post Office Name.');
      return;
    }

    for (const key of ['Pic1', 'Pic2', 'Pic3'] as const) {
      const s = slots[key];
      if (s.kind === 'url' && s.url.trim() && !isValidHttpUrl(s.url.trim())) {
        setSubmitError(`${key} must be a valid http:// or https:// image URL.`);
        return;
      }
    }

    const photoCount = countFilledSlots();
    if (photoCount === 0) {
      setSubmitError('Please upload or link at least one building photo.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/intake/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          poName: trimmedName,
          pic1: toApiSlot(slots.Pic1),
          pic2: toApiSlot(slots.Pic2),
          pic3: toApiSlot(slots.Pic3),
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        rowNumber?: number;
      };

      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Submission failed. Please try again.');
      }

      setReceipt({
        poName: trimmedName,
        photoCount,
        rowNumber: data.rowNumber,
        submittedAt: new Date().toLocaleString(undefined, {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        }),
      });
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Could not submit photos. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar Contract: clean single row */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-8 px-6">
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-[var(--font-display)]">
            BuildingPictures
          </span>

          <button
            type="button"
            onClick={onOpenAdmin}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0"
          >
            <Lock className="h-3.5 w-3.5 text-slate-500 shrink-0" aria-hidden="true" />
            <span>Owner Admin</span>
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
        {receipt ? (
          <div className="mx-auto max-w-lg rounded-lg border border-slate-200 bg-white p-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-md bg-emerald-50 text-emerald-700">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
              Photos Submitted
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Thank you. Your building photos for{' '}
              <span className="font-semibold text-slate-900">{receipt.poName}</span> have been
              saved to the <span className="font-mono text-slate-900">BuildingPictures</span>{' '}
              Google Sheet and Drive.
            </p>

            <div className="mt-6 grid grid-cols-2 divide-x divide-slate-200 rounded-md border border-slate-200 bg-slate-50 py-3 text-xs">
              <div className="px-3">
                <p className="text-slate-500">Photos Uploaded</p>
                <p className="mt-0.5 text-sm font-semibold text-slate-900 tabular-nums">
                  {receipt.photoCount} of 3
                </p>
              </div>
              <div className="px-3">
                <p className="text-slate-500">
                  {receipt.rowNumber ? 'Sheet Row' : 'Submitted'}
                </p>
                <p className="mt-0.5 text-sm font-semibold text-slate-900 tabular-nums">
                  {receipt.rowNumber ? `Row ${receipt.rowNumber}` : receipt.submittedAt}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleReset}
              className="mt-7 inline-flex items-center justify-center rounded-md bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap"
            >
              Submit Another Post Office
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            <div>
              <p className="text-xs font-semibold text-blue-700">
                Public Photo Submission · No Sign-In Required
              </p>
              <h1
                className="mt-1.5 text-3xl font-bold tracking-tight text-slate-900"
                style={{ textWrap: 'balance' }}
              >
                Post Office Building Photos
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
                Enter your Post Office Name and upload up to three clear photos of the building.
                Submissions go directly into the{' '}
                <span className="font-mono text-slate-900">BuildingPictures</span> Google Sheet
                and Google Drive.
              </p>
            </div>

            {isConfigured === false && (
              <div
                className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
                role="status"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">
                      {invalidFormat
                        ? 'Google Sheets intake URL format is invalid'
                        : 'Owner setup pending'}
                    </p>
                    <p className="mt-0.5 text-xs text-amber-800">
                      Link your Google Apps Script Web App URL once so Post Offices can submit
                      directly to your Google Sheet and Drive without signing in.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  className="rounded-md bg-amber-700 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-amber-800 whitespace-nowrap shrink-0"
                >
                  Open Owner Setup
                </button>
              </div>
            )}

            <form
              onSubmit={handleSubmit}
              className="rounded-lg border border-slate-200 bg-white p-6 sm:p-8 space-y-7"
            >
              {/* Post Office Name */}
              <div>
                <label
                  htmlFor="public-po-name"
                  className="block text-sm font-semibold text-slate-900"
                >
                  Post Office Name
                  <span className="ml-1 text-red-700" aria-hidden="true">
                    *
                  </span>
                </label>
                <input
                  id="public-po-name"
                  type="text"
                  required
                  maxLength={160}
                  value={poName}
                  onChange={(e) => {
                    setPoName(e.target.value);
                    if (submitError) setSubmitError(null);
                  }}
                  placeholder="e.g. GPO Lahore — Mall Road Branch"
                  className="mt-2 w-full rounded-md border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600"
                />
              </div>

              {/* 3 Building photo slots */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <p className="text-sm font-semibold text-slate-900">Building Pictures</p>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {countFilledSlots()} of 3 added
                  </span>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  {(
                    [
                      { key: 'Pic1', title: 'Picture 1', hint: 'Front view' },
                      { key: 'Pic2', title: 'Picture 2', hint: 'Side / entrance' },
                      { key: 'Pic3', title: 'Picture 3', hint: 'Interior / signboard' },
                    ] as const
                  ).map(({ key, title, hint }) => {
                    const slot = slots[key];
                    const mode = slotModes[key];
                    const error = slotErrors[key];
                    const isBusy = processingSlot === key;
                    const previewSrc =
                      slot.kind === 'upload'
                        ? slot.data.previewUrl
                        : slot.kind === 'url' && isValidHttpUrl(slot.url.trim())
                        ? slot.url.trim()
                        : '';

                    return (
                      <div key={key} className="flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-800">
                            {title}
                            <span className="ml-1.5 font-normal text-slate-400">
                              {hint}
                            </span>
                          </span>
                          <div className="inline-flex rounded border border-slate-200 bg-slate-100 p-0.5 text-[10px] font-medium">
                            <button
                              type="button"
                              onClick={() =>
                                setSlotModes((prev) => ({ ...prev, [key]: 'upload' }))
                              }
                              className={`rounded px-1.5 py-0.5 transition-colors ${
                                mode === 'upload'
                                  ? 'bg-white text-slate-900 shadow-xs'
                                  : 'text-slate-600'
                              }`}
                            >
                              Photo
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setSlotModes((prev) => ({ ...prev, [key]: 'url' }))
                              }
                              className={`rounded px-1.5 py-0.5 transition-colors ${
                                mode === 'url'
                                  ? 'bg-white text-slate-900 shadow-xs'
                                  : 'text-slate-600'
                              }`}
                            >
                              Link
                            </button>
                          </div>
                        </div>

                        <div
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={(e) => {
                            e.preventDefault();
                            if (mode === 'upload') {
                              void handleFileSelect(key, e.dataTransfer.files?.[0]);
                            }
                          }}
                          className="overflow-hidden rounded-md border border-slate-200 bg-white"
                        >
                          <div className="relative aspect-[4/3] w-full bg-slate-100 flex items-center justify-center">
                            {previewSrc ? (
                              <img
                                src={previewSrc}
                                alt={`${title} preview`}
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex flex-col items-center gap-1.5 text-slate-400">
                                <Camera className="h-5 w-5" aria-hidden="true" />
                                <span className="text-[11px] font-medium">
                                  {isBusy ? 'Preparing…' : 'No photo yet'}
                                </span>
                              </div>
                            )}

                            {isBusy && (
                              <div className="absolute inset-0 flex items-center justify-center bg-slate-900/50 text-white">
                                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                              </div>
                            )}

                            {slot.kind !== 'empty' && !isBusy && (
                              <button
                                type="button"
                                onClick={() =>
                                  setSlots((prev) => ({ ...prev, [key]: { kind: 'empty' } }))
                                }
                                aria-label={`Remove ${title}`}
                                className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-md bg-slate-900/75 text-white hover:bg-red-700"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>

                          <div className="border-t border-slate-200 p-2.5">
                            {mode === 'upload' ? (
                              <>
                                <input
                                  ref={(el) => {
                                    fileRefs.current[key] = el;
                                  }}
                                  type="file"
                                  accept="image/*"
                                  capture="environment"
                                  className="sr-only"
                                  onChange={(e) =>
                                    void handleFileSelect(key, e.target.files?.[0])
                                  }
                                />
                                <button
                                  type="button"
                                  disabled={isBusy || isSubmitting}
                                  onClick={() => fileRefs.current[key]?.click()}
                                  className="flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                                >
                                  <Camera className="h-3.5 w-3.5 text-slate-600 shrink-0" aria-hidden="true" />
                                  <span>
                                    {slot.kind === 'upload' ? 'Replace photo' : 'Choose photo'}
                                  </span>
                                </button>
                                {slot.kind === 'upload' && (
                                  <p className="mt-1 truncate text-center text-[10px] text-slate-500 tabular-nums">
                                    Ready · {formatBytes(slot.data.sizeBytes)}
                                  </p>
                                )}
                              </>
                            ) : (
                              <div className="relative flex items-center">
                                <Link2
                                  className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400"
                                  aria-hidden="true"
                                />
                                <input
                                  type="url"
                                  value={slot.kind === 'url' ? slot.url : ''}
                                  onChange={(e) =>
                                    setSlots((prev) => ({
                                      ...prev,
                                      [key]: { kind: 'url', url: e.target.value },
                                    }))
                                  }
                                  placeholder="https://..."
                                  className="w-full rounded-md border border-slate-300 bg-white py-1.5 pr-2 pl-7 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600"
                                />
                              </div>
                            )}

                            {error && (
                              <p className="mt-1.5 text-[11px] font-medium text-red-700" role="alert">
                                {error}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {submitError && (
                <div
                  className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
                  role="alert"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{submitError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-5">
                <p className="text-xs text-slate-500">
                  Photos are resized automatically for fast mobile upload.
                </p>

                <button
                  type="submit"
                  disabled={isSubmitting || Boolean(processingSlot)}
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-blue-700 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                >
                  {isSubmitting ? (
                    <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
                  ) : (
                    <Send className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>{isSubmitting ? 'Uploading Photos…' : 'Submit Building Photos'}</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-6 py-4 text-xs text-slate-500">
          <span>BuildingPictures — Post Office Photo Intake</span>
          <button
            type="button"
            onClick={onOpenAdmin}
            className="font-medium text-slate-600 transition-colors hover:text-slate-900"
          >
            Admin sign-in to generate Google Slides
          </button>
        </div>
      </footer>
    </div>
  );
}

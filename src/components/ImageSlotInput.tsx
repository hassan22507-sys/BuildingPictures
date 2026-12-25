import { useRef, useState } from 'react';
import { Link2, Loader2, Trash2, Upload } from 'lucide-react';
import { SmartImage } from './SmartImage';
import { ApiError, isValidHttpUrl, uploadImageToDrive } from '../lib/workspaceApi';

interface ImageSlotInputProps {
  slotLabel: 'Pic1' | 'Pic2' | 'Pic3';
  displayLabel: string;
  value: string;
  poName: string;
  token: string;
  onChange: (nextUrl: string) => void;
  onUnauthorized: () => void;
  onUploadingChange?: (isUploading: boolean) => void;
}

export function ImageSlotInput({
  slotLabel,
  displayLabel,
  value,
  poName,
  token,
  onChange,
  onUnauthorized,
  onUploadingChange,
}: ImageSlotInputProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [mode, setMode] = useState<'upload' | 'url'>('upload');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setUploadError('Please select a valid image file (JPG, PNG, or WebP).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setUploadError('Image exceeds the 10 MB upload limit.');
      return;
    }

    setUploadError(null);
    setIsUploading(true);
    onUploadingChange?.(true);

    try {
      const result = await uploadImageToDrive(token, file, poName, slotLabel);
      onChange(result.imageUrl);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setUploadError(
        err instanceof Error ? err.message : 'Failed to upload image to Google Drive.'
      );
    } finally {
      setIsUploading(false);
      onUploadingChange?.(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const hasInvalidUrl = Boolean(value.trim()) && !isValidHttpUrl(value.trim());

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <label className="text-sm font-semibold text-slate-900">
          {displayLabel}
          <span className="ml-1.5 font-mono text-xs font-normal text-slate-500">
            {slotLabel}
          </span>
        </label>

        <div className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-medium">
          <button
            type="button"
            onClick={() => setMode('upload')}
            className={`rounded px-2 py-0.5 transition-colors whitespace-nowrap shrink-0 ${
              mode === 'upload'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Upload
          </button>
          <button
            type="button"
            onClick={() => setMode('url')}
            className={`rounded px-2 py-0.5 transition-colors whitespace-nowrap shrink-0 ${
              mode === 'url'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            URL
          </button>
        </div>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (mode === 'upload') setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          if (mode === 'upload') {
            const file = e.dataTransfer.files?.[0];
            void handleFile(file);
          }
        }}
        className={`relative overflow-hidden rounded-md border transition-colors ${
          isDragOver
            ? 'border-blue-600 bg-blue-50/50'
            : 'border-slate-200 bg-white'
        }`}
      >
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
          <SmartImage
            src={value}
            alt={`${displayLabel} preview`}
            emptyLabel={isUploading ? 'Uploading…' : 'No photo selected'}
            className="h-full w-full"
          />

          {isUploading && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-900/55 text-white">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              <span className="text-xs font-medium">Uploading to Drive…</span>
            </div>
          )}

          {value && !isUploading && (
            <button
              type="button"
              onClick={() => {
                onChange('');
                setUploadError(null);
              }}
              aria-label={`Remove ${displayLabel}`}
              className="absolute top-2 right-2 inline-flex h-8 w-8 items-center justify-center rounded-md bg-slate-900/75 text-white transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="border-t border-slate-200 p-2.5">
          {mode === 'upload' ? (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => void handleFile(e.target.files?.[0])}
                disabled={isUploading}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                className="flex w-full items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-50 whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5 text-slate-600 shrink-0" aria-hidden="true" />
                <span>{value ? 'Replace photo' : 'Upload photo'}</span>
              </button>
            </>
          ) : (
            <div className="relative flex items-center">
              <Link2
                className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="url"
                value={value}
                onChange={(e) => {
                  setUploadError(null);
                  onChange(e.target.value);
                }}
                placeholder="https://example.com/photo.jpg"
                className="w-full rounded-md border border-slate-300 bg-white py-1.5 pr-2.5 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600"
              />
            </div>
          )}

          {uploadError && (
            <p className="mt-1.5 text-[11px] font-medium text-red-700" role="alert">
              {uploadError}
            </p>
          )}
          {hasInvalidUrl && !uploadError && (
            <p className="mt-1.5 text-[11px] font-medium text-amber-700">
              Enter a valid http:// or https:// image URL.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

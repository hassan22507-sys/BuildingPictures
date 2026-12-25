import { useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  Pencil,
  Presentation,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { BuildingEntry } from '../types';
import { SmartImage } from './SmartImage';
import { getDisplayImageUrl } from '../lib/workspaceApi';

interface SheetTableProps {
  entries: BuildingEntry[];
  isLoading: boolean;
  isGenerating: boolean;
  onEdit: (entry: BuildingEntry) => void;
  onDelete: (entry: BuildingEntry) => void;
  onGenerateSingleSlide: (entry: BuildingEntry) => void;
  onGenerateAllSlides: () => void;
  onGoToForm: () => void;
}

export function SheetTable({
  entries,
  isLoading,
  isGenerating,
  onEdit,
  onDelete,
  onGenerateSingleSlide,
  onGenerateAllSlides,
  onGoToForm,
}: SheetTableProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [lightbox, setLightbox] = useState<{
    poName: string;
    label: string;
    url: string;
  } | null>(null);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (entry) =>
        entry.poName.toLowerCase().includes(q) ||
        String(entry.rowNumber).includes(q)
    );
  }, [entries, searchQuery]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="relative w-full max-w-xs">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by PO name or row…"
            className="w-full rounded-md border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600"
          />
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
            {filtered.length} of {entries.length}{' '}
            {entries.length === 1 ? 'entry' : 'entries'}
          </span>
          <button
            type="button"
            onClick={onGenerateAllSlides}
            disabled={entries.length === 0 || isGenerating}
            className="inline-flex items-center gap-2 rounded-md bg-amber-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-amber-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Presentation className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Generate All Slides</span>
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        {isLoading ? (
          <div className="divide-y divide-slate-200">
            {[1, 2, 3].map((row) => (
              <div
                key={row}
                className="grid grid-cols-12 items-center gap-4 px-5 py-4 animate-pulse"
              >
                <div className="col-span-1 h-4 w-6 rounded bg-slate-200" />
                <div className="col-span-3 h-4 w-36 rounded bg-slate-200" />
                <div className="col-span-2 h-16 rounded bg-slate-200" />
                <div className="col-span-2 h-16 rounded bg-slate-200" />
                <div className="col-span-2 h-16 rounded bg-slate-200" />
                <div className="col-span-2 h-7 rounded bg-slate-200" />
              </div>
            ))}
          </div>
        ) : entries.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-md bg-slate-100 text-slate-500">
              <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="mt-4 text-sm font-semibold text-slate-900">
              No building entries yet
            </h3>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-600">
              Add your first PO name and building photos in the Entry Form. Every submission
              updates the BuildingPictures Google Sheet automatically.
            </p>
            <button
              type="button"
              onClick={onGoToForm}
              className="mt-5 rounded-md bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap"
            >
              Add First Entry
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-700">
              No entries match &ldquo;{searchQuery}&rdquo;
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="mt-2 text-xs font-semibold text-blue-700 hover:underline"
            >
              Clear search
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="w-16 px-4 py-3 font-mono">Row</th>
                  <th className="min-w-[200px] px-4 py-3">POName</th>
                  <th className="w-36 px-3 py-3">Pic1</th>
                  <th className="w-36 px-3 py-3">Pic2</th>
                  <th className="w-36 px-3 py-3">Pic3</th>
                  <th className="w-44 px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((entry) => (
                  <tr
                    key={entry.rowNumber}
                    className="transition-colors hover:bg-slate-50/70"
                  >
                    <td className="px-4 py-3 font-mono text-xs text-slate-500 tabular-nums align-middle">
                      {entry.rowNumber}
                    </td>
                    <td className="px-4 py-3 align-middle">
                      <p className="text-sm font-semibold text-slate-900">
                        {entry.poName || <span className="text-slate-400">Untitled</span>}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                        {[entry.pic1, entry.pic2, entry.pic3].filter(Boolean).length} of 3 photos
                      </p>
                    </td>
                    {(
                      [
                        { key: 'Pic1', url: entry.pic1 },
                        { key: 'Pic2', url: entry.pic2 },
                        { key: 'Pic3', url: entry.pic3 },
                      ] as const
                    ).map((slot) => (
                      <td key={slot.key} className="px-3 py-3 align-middle">
                        <div className="h-[68px] w-[108px] overflow-hidden rounded border border-slate-200 bg-slate-100">
                          <SmartImage
                            src={slot.url}
                            alt={`${entry.poName} ${slot.key}`}
                            emptyLabel="—"
                            className="h-full w-full transition-transform duration-150 hover:scale-105"
                            onClick={
                              slot.url
                                ? () =>
                                    setLightbox({
                                      poName: entry.poName || `Row ${entry.rowNumber}`,
                                      label: slot.key,
                                      url: slot.url,
                                    })
                                : undefined
                            }
                          />
                        </div>
                      </td>
                    ))}
                    <td className="px-4 py-3 text-right align-middle">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onGenerateSingleSlide(entry)}
                          disabled={isGenerating}
                          title="Generate Google Slide for this entry"
                          className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100 disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          <Presentation className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Slide</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onEdit(entry)}
                          aria-label={`Edit row ${entry.rowNumber}`}
                          title="Edit entry"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(entry)}
                          aria-label={`Delete row ${entry.rowNumber}`}
                          title="Delete row"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Lightbox modal */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightbox(null)}
        >
          <div
            className="w-full max-w-3xl overflow-hidden rounded-lg bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">{lightbox.poName}</p>
                <p className="text-xs text-slate-500 font-mono">{lightbox.label}</p>
              </div>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                aria-label="Close image preview"
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="bg-slate-950 p-2 flex items-center justify-center max-h-[75vh]">
              <img
                src={getDisplayImageUrl(lightbox.url)}
                alt={`${lightbox.poName} ${lightbox.label}`}
                referrerPolicy="no-referrer"
                className="max-h-[70vh] w-auto object-contain rounded-sm"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

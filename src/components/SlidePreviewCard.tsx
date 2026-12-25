import { Loader2, Presentation } from 'lucide-react';
import type { BuildingEntry, EntryDraft } from '../types';
import { SmartImage } from './SmartImage';

interface SlidePreviewCardProps {
  draft: EntryDraft;
  entriesCount: number;
  isGenerating: boolean;
  progressText: string | null;
  deckTitle: string;
  onDeckTitleChange: (title: string) => void;
  onGenerateAllSlides: () => void;
  onGenerateCurrentSlide: () => void;
  hasSheet: boolean;
  editingEntry: BuildingEntry | null;
}

export function SlidePreviewCard({
  draft,
  entriesCount,
  isGenerating,
  progressText,
  deckTitle,
  onDeckTitleChange,
  onGenerateAllSlides,
  onGenerateCurrentSlide,
  hasSheet,
  editingEntry,
}: SlidePreviewCardProps) {
  const previewTitle = draft.poName.trim() || 'PO Name Preview';
  const hasDraftContent = Boolean(
    draft.poName.trim() || draft.pic1.trim() || draft.pic2.trim() || draft.pic3.trim()
  );

  return (
    <div className="flex h-full flex-col justify-between rounded-lg border border-slate-200 bg-white p-6">
      <div>
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Generate Google Slides
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Creates a 16:9 presentation with one dedicated slide per{' '}
              <span className="font-mono text-slate-900">BuildingPictures</span> row and all three
              embedded photos.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500 whitespace-nowrap shrink-0 tabular-nums">
            16:9 Deck
          </span>
        </div>

        {/* Live Slide Layout Preview */}
        <div className="mt-5">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span>Slide layout preview</span>
            <span className="font-mono tabular-nums">
              {editingEntry ? `Row ${editingEntry.rowNumber}` : 'Current form'}
            </span>
          </div>

          <div className="aspect-[16/9] w-full overflow-hidden rounded-md border border-slate-200 bg-slate-50 flex flex-col">
            <div className="flex items-center justify-between border-b-2 border-blue-700 bg-white px-4 py-2.5">
              <p className="truncate text-xs font-bold text-slate-900">{previewTitle}</p>
              <span className="font-mono text-[10px] text-slate-500 whitespace-nowrap shrink-0 tabular-nums">
                {editingEntry
                  ? `Row ${editingEntry.rowNumber}`
                  : `Slide ${Math.max(1, entriesCount + 1)}`}
              </span>
            </div>

            <div className="grid flex-1 grid-cols-3 gap-2.5 p-3">
              {[
                { label: 'Pic 1', url: draft.pic1 },
                { label: 'Pic 2', url: draft.pic2 },
                { label: 'Pic 3', url: draft.pic3 },
              ].map((slot) => (
                <div
                  key={slot.label}
                  className="flex flex-col overflow-hidden rounded-sm border border-slate-200 bg-white p-1.5"
                >
                  <div className="flex-1 overflow-hidden rounded-[2px] bg-slate-100">
                    <SmartImage
                      src={slot.url}
                      alt={`${slot.label} slide preview`}
                      emptyLabel="Empty"
                      className="h-full w-full"
                    />
                  </div>
                  <span className="mt-1 text-center text-[10px] font-semibold text-slate-600">
                    {slot.label}
                  </span>
                </div>
              ))}
            </div>

            <div className="px-4 pb-2 text-[9px] text-slate-400">
              Source: Google Sheet &quot;BuildingPictures&quot; · Columns: POName, Pic1, Pic2, Pic3
            </div>
          </div>
        </div>

        {/* Deck title input */}
        <div className="mt-5">
          <label
            htmlFor="deck-title-input"
            className="block text-xs font-semibold text-slate-700"
          >
            Presentation title
          </label>
          <input
            id="deck-title-input"
            type="text"
            value={deckTitle}
            onChange={(e) => onDeckTitleChange(e.target.value)}
            placeholder="BuildingPictures Presentation"
            disabled={isGenerating}
            className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600 disabled:bg-slate-50"
          />
        </div>
      </div>

      {/* Dedicated slide generation controls */}
      <div className="mt-6 space-y-2.5 border-t border-slate-200 pt-5">
        <button
          type="button"
          onClick={onGenerateAllSlides}
          disabled={!hasSheet || entriesCount === 0 || isGenerating}
          className="flex w-full items-center justify-center gap-2 rounded-md bg-amber-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-amber-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
        >
          {isGenerating ? (
            <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
          ) : (
            <Presentation className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span className="tabular-nums">
            {isGenerating
              ? 'Generating Slides…'
              : `Generate Slides for All Entries (${entriesCount})`}
          </span>
        </button>

        <button
          type="button"
          onClick={onGenerateCurrentSlide}
          disabled={!hasDraftContent || isGenerating}
          className="flex w-full items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
        >
          <Presentation className="h-3.5 w-3.5 text-amber-700 shrink-0" aria-hidden="true" />
          <span>Generate Slide for Current Entry Only</span>
        </button>

        {progressText && (
          <p className="pt-1 text-center text-xs font-medium text-slate-600" role="status">
            {progressText}
          </p>
        )}

        {entriesCount === 0 && !isGenerating && (
          <p className="pt-0.5 text-center text-xs text-slate-500">
            Save at least one entry to the sheet to generate a multi-entry slide deck.
          </p>
        )}
      </div>
    </div>
  );
}

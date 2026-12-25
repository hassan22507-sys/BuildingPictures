import { ExternalLink, Presentation, RefreshCw, Trash2 } from 'lucide-react';
import type { SlideDeckItem } from '../types';

interface SlideDecksViewProps {
  decks: SlideDeckItem[];
  isLoading: boolean;
  isGenerating: boolean;
  entriesCount: number;
  onRefresh: () => void;
  onGenerateAllSlides: () => void;
  onDeleteDeck: (deck: SlideDeckItem) => void;
}

function formatDate(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function SlideDecksView({
  decks,
  isLoading,
  isGenerating,
  entriesCount,
  onRefresh,
  onGenerateAllSlides,
  onDeleteDeck,
}: SlideDecksViewProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Generated Slide Decks</h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Google Slides presentations created from this app in your Google Drive.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={onGenerateAllSlides}
            disabled={entriesCount === 0 || isGenerating}
            className="inline-flex items-center gap-1.5 rounded-md bg-amber-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-amber-800 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Presentation className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Generate New Deck</span>
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        {isLoading ? (
          <div className="divide-y divide-slate-200">
            {[1, 2, 3].map((idx) => (
              <div key={idx} className="flex items-center justify-between px-5 py-4 animate-pulse">
                <div className="space-y-2">
                  <div className="h-4 w-56 rounded bg-slate-200" />
                  <div className="h-3 w-36 rounded bg-slate-200" />
                </div>
                <div className="h-8 w-24 rounded bg-slate-200" />
              </div>
            ))}
          </div>
        ) : decks.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-md bg-amber-50 text-amber-700">
              <Presentation className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="mt-4 text-sm font-semibold text-slate-900">
              No slide decks generated yet
            </h3>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-600">
              Use the Generate Google Slides button on the Entry Form to turn every row in
              BuildingPictures into a formatted presentation.
            </p>
            <button
              type="button"
              onClick={onGenerateAllSlides}
              disabled={entriesCount === 0 || isGenerating}
              className="mt-5 rounded-md bg-amber-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-amber-800 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
            >
              Generate Deck ({entriesCount})
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-slate-200">
            {decks.map((deck) => (
              <li
                key={deck.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-slate-50/70"
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-amber-50 text-amber-700">
                    <Presentation className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">{deck.name}</p>
                    <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                      Created {formatDate(deck.createdTime)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={deck.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
                  >
                    <span>Open in Slides</span>
                    <ExternalLink className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                  </a>
                  <button
                    type="button"
                    onClick={() => onDeleteDeck(deck)}
                    aria-label={`Delete ${deck.name}`}
                    title="Delete presentation"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

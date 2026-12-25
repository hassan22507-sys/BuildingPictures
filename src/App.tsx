import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  clearAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './lib/firebaseAuth';
import {
  ApiError,
  SHEET_NAME,
  appendSheetEntry,
  createBuildingPicturesSheet,
  deleteDriveFile,
  deleteSheetRow,
  fetchSheetEntries,
  fetchSheetInfo,
  findBuildingPicturesSheet,
  generateSlidesPresentation,
  initializeHeadersAndFormatting,
  isValidHttpUrl,
  listGeneratedDecks,
  updateSheetEntry,
} from './lib/workspaceApi';
import type {
  BuildingEntry,
  ConfirmDialogState,
  EntryDraft,
  NoticeBanner,
  SheetInfo,
  SlideDeckItem,
  WorkspaceTab,
} from './types';
import { PublicPostOfficeForm } from './components/PublicPostOfficeForm';
import { PublicSetupPanel } from './components/PublicSetupPanel';
import { SignedOutLanding } from './components/SignedOutLanding';
import { ImageSlotInput } from './components/ImageSlotInput';
import { SlidePreviewCard } from './components/SlidePreviewCard';
import { SheetTable } from './components/SheetTable';
import { SlideDecksView } from './components/SlideDecksView';
import { ConfirmModal } from './components/ConfirmModal';

const OWNER_EMAIL = 'hassan22507@gmail.com';

const EMPTY_DRAFT: EntryDraft = {
  poName: '',
  pic1: '',
  pic2: '',
  pic3: '',
};

function defaultDeckTitle(): string {
  const dateStr = new Date().toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  return `BuildingPictures — ${dateStr}`;
}

export default function App() {
  // Public form is the default view so Post Offices NEVER see Google Sign-In.
  const [viewMode, setViewMode] = useState<'public' | 'admin'>(() =>
    typeof window !== 'undefined' && window.location.hash === '#admin' ? 'admin' : 'public'
  );

  // Auth state (used exclusively in Owner Admin view)
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Admin Navigation
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('sheet');

  // Google Sheet & Slides state
  const [sheetInfo, setSheetInfo] = useState<SheetInfo | null>(null);
  const [entries, setEntries] = useState<BuildingEntry[]>([]);
  const [decks, setDecks] = useState<SlideDeckItem[]>([]);
  const [isBootstrapping, setIsBootstrapping] = useState(false);
  const [isRefreshingSheet, setIsRefreshingSheet] = useState(false);
  const [isRefreshingDecks, setIsRefreshingDecks] = useState(false);
  const [isCreatingSheet, setIsCreatingSheet] = useState(false);

  // Admin manual entry / edit form state
  const [draft, setDraft] = useState<EntryDraft>(EMPTY_DRAFT);
  const [editingEntry, setEditingEntry] = useState<BuildingEntry | null>(null);
  const [storeAsFormula, setStoreAsFormula] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);

  // Slide generation state
  const [deckTitle, setDeckTitle] = useState<string>(defaultDeckTitle);
  const [isGeneratingSlides, setIsGeneratingSlides] = useState(false);
  const [generationProgress, setGenerationProgress] = useState<string | null>(null);

  // UI feedback & confirmation dialog
  const [notice, setNotice] = useState<NoticeBanner | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  const isOwnerAccount =
    Boolean(user?.email) && user?.email?.toLowerCase() === OWNER_EMAIL.toLowerCase();

  const openAdmin = useCallback(() => {
    setViewMode('admin');
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', '#admin');
    }
  }, []);

  const openPublic = useCallback(() => {
    setViewMode('public');
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, []);

  const pushNotice = useCallback((next: Omit<NoticeBanner, 'id'>) => {
    setNotice({ ...next, id: `${Date.now()}` });
  }, []);

  const handleUnauthorized = useCallback(() => {
    clearAccessToken();
    setToken(null);
    setUser(null);
    setNeedsAuth(true);
    setAuthNotice('Your Google session expired. Please sign in again to continue.');
  }, []);

  const loadWorkspaceData = useCallback(
    async (accessToken: string) => {
      setIsBootstrapping(true);
      setIsRefreshingDecks(true);
      try {
        const [foundSheet, foundDecks] = await Promise.all([
          findBuildingPicturesSheet(accessToken),
          listGeneratedDecks(accessToken).catch((err) => {
            if (err instanceof ApiError && err.status === 401) throw err;
            return [] as SlideDeckItem[];
          }),
        ]);

        setDecks(foundDecks);
        setSheetInfo(foundSheet);

        if (foundSheet) {
          const rows = await fetchSheetEntries(
            accessToken,
            foundSheet.spreadsheetId,
            foundSheet.sheetTitle
          );
          setEntries(rows);
        } else {
          setEntries([]);
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          handleUnauthorized();
          return;
        }
        pushNotice({
          type: 'error',
          title: 'Could not load Google Workspace data',
          message:
            err instanceof Error
              ? err.message
              : 'Please verify your connection and try refreshing.',
        });
      } finally {
        setIsBootstrapping(false);
        setIsRefreshingDecks(false);
      }
    },
    [handleUnauthorized, pushNotice]
  );

  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      if (result) {
        setToken(result.accessToken);
        setUser(result.user);
        setNeedsAuth(false);
        if (result.user.email?.toLowerCase() === OWNER_EMAIL.toLowerCase()) {
          await loadWorkspaceData(result.accessToken);
        }
      }
    } catch (err) {
      console.error('Sign in failed:', err);
      setAuthNotice(
        'Sign-in was cancelled or blocked. Please allow pop-ups and try again.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    setToken(null);
    setNeedsAuth(true);
    setSheetInfo(null);
    setEntries([]);
    setDecks([]);
    setDraft(EMPTY_DRAFT);
    setEditingEntry(null);
    setNotice(null);
    setAuthNotice(null);
  };

  const handleCreateSheet = async (): Promise<SheetInfo | null> => {
    if (!token) return null;
    setIsCreatingSheet(true);
    try {
      const created = await createBuildingPicturesSheet(token);
      setSheetInfo(created);
      setEntries([]);
      pushNotice({
        type: 'success',
        title: `Created Google Sheet "${SHEET_NAME}"`,
        message: 'Columns POName, Pic1, Pic2, and Pic3 are formatted and ready for entries.',
        actionLabel: 'Open Sheet',
        actionUrl: created.spreadsheetUrl,
      });
      return created;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleUnauthorized();
        return null;
      }
      pushNotice({
        type: 'error',
        title: 'Could not create BuildingPictures sheet',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
      return null;
    } finally {
      setIsCreatingSheet(false);
    }
  };

  const handleRefreshSheet = async () => {
    if (!token) return;
    if (!sheetInfo) {
      await loadWorkspaceData(token);
      return;
    }
    setIsRefreshingSheet(true);
    try {
      const latestInfo = await fetchSheetInfo(token, sheetInfo.spreadsheetId);
      setSheetInfo(latestInfo);
      const rows = await fetchSheetEntries(
        token,
        latestInfo.spreadsheetId,
        latestInfo.sheetTitle
      );
      setEntries(rows);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleUnauthorized();
        return;
      }
      pushNotice({
        type: 'error',
        title: 'Could not refresh sheet',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsRefreshingSheet(false);
    }
  };

  const handleRefreshDecks = async () => {
    if (!token) return;
    setIsRefreshingDecks(true);
    try {
      const list = await listGeneratedDecks(token);
      setDecks(list);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleUnauthorized();
        return;
      }
      pushNotice({
        type: 'error',
        title: 'Could not refresh slide decks',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsRefreshingDecks(false);
    }
  };

  const handleFixHeaders = () => {
    if (!token || !sheetInfo) return;
    setConfirmDialog({
      isOpen: true,
      title: 'Apply required column headers?',
      description: `This will write "POName", "Pic1", "Pic2", and "Pic3" into row 1 (A1:D1) of "${sheetInfo.title}" (${sheetInfo.sheetTitle}) and format the header row.`,
      confirmLabel: 'Apply Headers',
      variant: 'primary',
      details: ['A1: POName', 'B1: Pic1', 'C1: Pic2', 'D1: Pic3'],
      onConfirm: async () => {
        try {
          await initializeHeadersAndFormatting(
            token,
            sheetInfo.spreadsheetId,
            sheetInfo.sheetId,
            sheetInfo.sheetTitle
          );
          const refreshed = await fetchSheetInfo(token, sheetInfo.spreadsheetId);
          setSheetInfo(refreshed);
          const rows = await fetchSheetEntries(
            token,
            refreshed.spreadsheetId,
            refreshed.sheetTitle
          );
          setEntries(rows);
          pushNotice({
            type: 'success',
            title: 'Headers updated',
            message: 'Row 1 now matches POName, Pic1, Pic2, Pic3.',
          });
        } catch (err) {
          if (err instanceof ApiError && err.status === 401) {
            handleUnauthorized();
            return;
          }
          pushNotice({
            type: 'error',
            title: 'Failed to update headers',
            message: err instanceof Error ? err.message : 'Please try again.',
          });
        }
      },
    });
  };

  const validateDraft = (): boolean => {
    if (!draft.poName.trim()) {
      setFormError('Please enter a PO Name before saving.');
      return false;
    }
    const urlSlots: Array<[string, string]> = [
      ['Pic1', draft.pic1.trim()],
      ['Pic2', draft.pic2.trim()],
      ['Pic3', draft.pic3.trim()],
    ];
    for (const [label, val] of urlSlots) {
      if (val && !isValidHttpUrl(val)) {
        setFormError(`${label} must be a valid http:// or https:// image URL.`);
        return false;
      }
    }
    setFormError(null);
    return true;
  };

  const performSaveNewEntry = async () => {
    if (!token) return;
    setIsSaving(true);
    try {
      let targetSheet = sheetInfo;
      if (!targetSheet) {
        targetSheet = await handleCreateSheet();
        if (!targetSheet) return;
      }
      await appendSheetEntry(token, targetSheet, draft, storeAsFormula);
      const updatedRows = await fetchSheetEntries(
        token,
        targetSheet.spreadsheetId,
        targetSheet.sheetTitle
      );
      setEntries(updatedRows);
      const savedName = draft.poName.trim();
      setDraft(EMPTY_DRAFT);
      pushNotice({
        type: 'success',
        title: `Saved "${savedName}" to ${SHEET_NAME}`,
        message: 'Your Google Sheet has been updated automatically.',
        actionLabel: 'Open Sheet',
        actionUrl: targetSheet.spreadsheetUrl,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleUnauthorized();
        return;
      }
      pushNotice({
        type: 'error',
        title: 'Could not save entry to sheet',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || uploadingCount > 0) return;
    if (!validateDraft()) return;

    if (editingEntry && sheetInfo) {
      setConfirmDialog({
        isOpen: true,
        title: `Update Row ${editingEntry.rowNumber} in ${SHEET_NAME}?`,
        description: `This will overwrite row ${editingEntry.rowNumber} (${editingEntry.poName}) with your updated PO name and image slots.`,
        confirmLabel: 'Update Row',
        variant: 'primary',
        details: [
          `Row ${editingEntry.rowNumber} · POName: ${draft.poName.trim()}`,
          `Photos set: ${[draft.pic1, draft.pic2, draft.pic3].filter((v) => v.trim()).length} of 3`,
        ],
        onConfirm: async () => {
          setIsSaving(true);
          try {
            await updateSheetEntry(
              token,
              sheetInfo,
              editingEntry.rowNumber,
              draft,
              storeAsFormula
            );
            const updatedRows = await fetchSheetEntries(
              token,
              sheetInfo.spreadsheetId,
              sheetInfo.sheetTitle
            );
            setEntries(updatedRows);
            const updatedName = draft.poName.trim();
            setEditingEntry(null);
            setDraft(EMPTY_DRAFT);
            pushNotice({
              type: 'success',
              title: `Updated row ${editingEntry.rowNumber} ("${updatedName}")`,
              message: 'Changes are saved in your BuildingPictures Google Sheet.',
              actionLabel: 'Open Sheet',
              actionUrl: sheetInfo.spreadsheetUrl,
            });
          } catch (err) {
            if (err instanceof ApiError && err.status === 401) {
              handleUnauthorized();
              return;
            }
            pushNotice({
              type: 'error',
              title: 'Could not update row',
              message: err instanceof Error ? err.message : 'Please try again.',
            });
          } finally {
            setIsSaving(false);
          }
        },
      });
      return;
    }

    await performSaveNewEntry();
  };

  const handleEditEntry = (entry: BuildingEntry) => {
    setEditingEntry(entry);
    setDraft({
      poName: entry.poName,
      pic1: entry.pic1,
      pic2: entry.pic2,
      pic3: entry.pic3,
    });
    setFormError(null);
    setActiveTab('form');
  };

  const handleCancelEdit = () => {
    setEditingEntry(null);
    setDraft(EMPTY_DRAFT);
    setFormError(null);
  };

  const handleDeleteEntry = (entry: BuildingEntry) => {
    if (!token || !sheetInfo) return;
    setConfirmDialog({
      isOpen: true,
      title: `Delete row ${entry.rowNumber} from ${SHEET_NAME}?`,
      description: `This permanently removes "${entry.poName || `Row ${entry.rowNumber}`}" from your Google Sheet. Images stored in Google Drive will not be deleted.`,
      confirmLabel: 'Delete Row',
      variant: 'danger',
      details: [
        `Sheet: ${sheetInfo.title} (${sheetInfo.sheetTitle})`,
        `Row ${entry.rowNumber}: ${entry.poName || 'Untitled'}`,
      ],
      onConfirm: async () => {
        try {
          await deleteSheetRow(token, sheetInfo, entry.rowNumber);
          const updatedRows = await fetchSheetEntries(
            token,
            sheetInfo.spreadsheetId,
            sheetInfo.sheetTitle
          );
          setEntries(updatedRows);
          if (editingEntry?.rowNumber === entry.rowNumber) {
            handleCancelEdit();
          }
          pushNotice({
            type: 'info',
            title: `Deleted row ${entry.rowNumber}`,
            message: 'The BuildingPictures Google Sheet has been updated.',
          });
        } catch (err) {
          if (err instanceof ApiError && err.status === 401) {
            handleUnauthorized();
            return;
          }
          pushNotice({
            type: 'error',
            title: 'Could not delete row',
            message: err instanceof Error ? err.message : 'Please try again.',
          });
        }
      },
    });
  };

  const runSlideGeneration = async (
    targetEntries: BuildingEntry[],
    title: string,
    includeCoverSlide: boolean
  ) => {
    if (!token || targetEntries.length === 0) return;
    setIsGeneratingSlides(true);
    setGenerationProgress('Preparing slide presentation…');
    try {
      const result = await generateSlidesPresentation(token, targetEntries, title, {
        includeCoverSlide,
        onProgress: (label) => setGenerationProgress(label),
      });

      const updatedDecks = await listGeneratedDecks(token).catch(() => decks);
      setDecks(updatedDecks);

      if (result.failedImages.length > 0) {
        const failedSummary = result.failedImages
          .map((f) => `${f.poName} (${f.slot})`)
          .join(', ');
        pushNotice({
          type: 'warning',
          title: `Slide deck created (${result.slidesCreated} slides)`,
          message: `Embedded ${result.imagesEmbedded} photo(s). Google Slides could not fetch: ${failedSummary}. Make sure external URLs allow public access.`,
          actionLabel: 'Open Slides',
          actionUrl: result.presentationUrl,
        });
      } else {
        pushNotice({
          type: 'success',
          title: `Created "${result.title}"`,
          message: `${result.slidesCreated} slide(s) created with ${result.imagesEmbedded} embedded photo(s) from BuildingPictures.`,
          actionLabel: 'Open Slides',
          actionUrl: result.presentationUrl,
        });
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleUnauthorized();
        return;
      }
      pushNotice({
        type: 'error',
        title: 'Could not generate Google Slides',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsGeneratingSlides(false);
      setGenerationProgress(null);
    }
  };

  const handleGenerateAllSlides = async () => {
    if (!token || !sheetInfo) return;
    try {
      setGenerationProgress('Reading latest rows from Google Sheet…');
      setIsGeneratingSlides(true);
      const freshRows = await fetchSheetEntries(
        token,
        sheetInfo.spreadsheetId,
        sheetInfo.sheetTitle
      );
      setEntries(freshRows);

      if (freshRows.length === 0) {
        setIsGeneratingSlides(false);
        setGenerationProgress(null);
        pushNotice({
          type: 'info',
          title: 'No entries to export',
          message: 'Wait for Post Offices to submit entries or add one manually first.',
        });
        return;
      }

      const finalTitle = deckTitle.trim() || defaultDeckTitle();
      await runSlideGeneration(freshRows, finalTitle, true);
    } catch (err) {
      setIsGeneratingSlides(false);
      setGenerationProgress(null);
      if (err instanceof ApiError && err.status === 401) {
        handleUnauthorized();
        return;
      }
      pushNotice({
        type: 'error',
        title: 'Could not read sheet before generating slides',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  const handleGenerateCurrentEntrySlide = async () => {
    const label = draft.poName.trim() || 'Building Entry';
    const singleEntry: BuildingEntry = {
      rowNumber: editingEntry?.rowNumber ?? entries.length + 2,
      poName: label,
      pic1: draft.pic1.trim(),
      pic2: draft.pic2.trim(),
      pic3: draft.pic3.trim(),
    };
    await runSlideGeneration([singleEntry], `${SHEET_NAME} — ${label}`, false);
  };

  const handleGenerateSingleRowSlide = async (entry: BuildingEntry) => {
    const label = entry.poName || `Row ${entry.rowNumber}`;
    await runSlideGeneration([entry], `${SHEET_NAME} — ${label}`, false);
  };

  const handleDeleteDeck = (deck: SlideDeckItem) => {
    if (!token) return;
    setConfirmDialog({
      isOpen: true,
      title: `Delete "${deck.name}"?`,
      description:
        'This permanently deletes this Google Slides presentation from your Google Drive.',
      confirmLabel: 'Delete Presentation',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await deleteDriveFile(token, deck.id);
          setDecks((prev) => prev.filter((item) => item.id !== deck.id));
          pushNotice({
            type: 'info',
            title: 'Presentation deleted',
            message: `"${deck.name}" was removed from Google Drive.`,
          });
        } catch (err) {
          if (err instanceof ApiError && err.status === 401) {
            handleUnauthorized();
            return;
          }
          pushNotice({
            type: 'error',
            title: 'Could not delete presentation',
            message: err instanceof Error ? err.message : 'Please try again.',
          });
        }
      },
    });
  };

  // DEFAULT: Public Post Office upload form (NO Google Sign-In!)
  if (viewMode === 'public') {
    return <PublicPostOfficeForm onOpenAdmin={openAdmin} />;
  }

  // Checking auth only inside Owner Admin view
  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm font-medium text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
          <span>Checking owner session…</span>
        </div>
      </div>
    );
  }

  // Owner Admin Sign-In screen
  if (needsAuth) {
    return (
      <SignedOutLanding
        onSignIn={handleLogin}
        onBackToPublic={openPublic}
        isSigningIn={isLoggingIn}
        notice={authNotice}
      />
    );
  }

  // Restrict Admin Console strictly to owner email
  if (!isOwnerAccount) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-6">
        <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-8 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-md bg-red-50 text-red-700">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-slate-900">Owner Access Only</h1>
          <p className="mt-2 text-sm text-slate-600">
            Signed in as <span className="font-mono text-xs text-slate-900">{user?.email}</span>.
            Only the owner account can manage the BuildingPictures Google Sheet and generate slides.
          </p>
          <div className="mt-6 flex items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={openPublic}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Public Form
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="rounded-md bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: WorkspaceTab; label: string; count?: number }> = [
    { id: 'sheet', label: 'Sheet Records', count: entries.length },
    { id: 'form', label: 'Add Entry' },
    { id: 'slides', label: 'Slide Decks', count: decks.length },
    { id: 'setup', label: 'Public Setup' },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar Contract: 3 zones */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-6">
          {/* Zone 1: Single text wordmark */}
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-[var(--font-display)]">
            BuildingPictures
          </span>

          {/* Zone 2: Clean text navigation links */}
          <nav className="flex items-center gap-6 overflow-x-auto" aria-label="Admin navigation">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'text-slate-900 font-semibold'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <span>{item.label}</span>
                  {typeof item.count === 'number' && (
                    <span className="ml-1.5 font-mono text-xs text-slate-400 tabular-nums">
                      {item.count}
                    </span>
                  )}
                  {isActive && (
                    <span className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-700" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single account action */}
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0"
          >
            <LogOut className="h-3.5 w-3.5 text-slate-500 shrink-0" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-7 space-y-6">
        {/* Connected spreadsheet bar */}
        <section className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
              <span className="font-semibold text-slate-900">
                {sheetInfo ? sheetInfo.title : SHEET_NAME}
              </span>
              <span aria-hidden="true">·</span>
              {sheetInfo ? (
                <>
                  <span className="font-mono">{sheetInfo.sheetTitle}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {entries.length} {entries.length === 1 ? 'row' : 'rows'}
                  </span>
                </>
              ) : (
                <span>Not created yet</span>
              )}
              {user?.email && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{user.email}</span>
                </>
              )}
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
              {activeTab === 'sheet' && 'BuildingPictures Sheet Records'}
              {activeTab === 'form' &&
                (editingEntry
                  ? `Edit Entry — Row ${editingEntry.rowNumber}`
                  : 'Add Entry Manually')}
              {activeTab === 'slides' && 'Google Slides Presentations'}
              {activeTab === 'setup' && 'Public Post Office Form Setup'}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={openPublic}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>View Public Form</span>
            </button>

            <button
              type="button"
              onClick={() => void handleRefreshSheet()}
              disabled={isBootstrapping || isRefreshingSheet}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  isBootstrapping || isRefreshingSheet ? 'animate-spin' : ''
                }`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </button>

            {sheetInfo ? (
              <a
                href={sheetInfo.spreadsheetUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Open Google Sheet</span>
                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
              </a>
            ) : (
              <button
                type="button"
                onClick={() => void handleCreateSheet()}
                disabled={isCreatingSheet || isBootstrapping}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isCreatingSheet ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
                ) : (
                  <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>Create Sheet</span>
              </button>
            )}
          </div>
        </section>

        {/* Action feedback banner */}
        {notice && (
          <div
            role={notice.type === 'error' ? 'alert' : 'status'}
            className={`flex flex-wrap items-start justify-between gap-4 rounded-md border px-4 py-3 text-sm ${
              notice.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : notice.type === 'warning'
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : notice.type === 'error'
                ? 'border-red-200 bg-red-50 text-red-900'
                : 'border-slate-200 bg-white text-slate-800'
            }`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              {notice.type === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              ) : (
                <AlertCircle
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    notice.type === 'error'
                      ? 'text-red-700'
                      : notice.type === 'warning'
                      ? 'text-amber-700'
                      : 'text-slate-600'
                  }`}
                  aria-hidden="true"
                />
              )}
              <div className="min-w-0">
                <p className="font-semibold">{notice.title}</p>
                <p className="mt-0.5 text-xs opacity-90">{notice.message}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {notice.actionUrl && notice.actionLabel && (
                <a
                  href={notice.actionUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border border-current/25 bg-white/80 px-3 py-1 text-xs font-semibold transition-colors hover:bg-white whitespace-nowrap"
                >
                  <span>{notice.actionLabel}</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
              <button
                type="button"
                onClick={() => setNotice(null)}
                aria-label="Dismiss notification"
                className="rounded p-1 opacity-70 transition-opacity hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Header mismatch warning */}
        {sheetInfo && !sheetInfo.hasValidHeaders && (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <div>
                <p className="font-semibold">Column headers need alignment</p>
                <p className="text-xs text-amber-800">
                  Row 1 of <span className="font-mono">{sheetInfo.sheetTitle}</span> should be{' '}
                  <span className="font-mono">POName, Pic1, Pic2, Pic3</span>.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleFixHeaders}
              className="rounded-md bg-amber-700 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-amber-800 whitespace-nowrap shrink-0"
            >
              Apply Headers
            </button>
          </div>
        )}

        {/* Slide generation progress notice */}
        {isGeneratingSlides && generationProgress && activeTab !== 'form' && (
          <div className="flex items-center gap-2.5 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
            <Loader2 className="h-4 w-4 animate-spin shrink-0 text-amber-700" aria-hidden="true" />
            <span>{generationProgress}</span>
          </div>
        )}

        {/* Active admin tab */}
        {activeTab === 'sheet' && (
          <SheetTable
            entries={entries}
            isLoading={isBootstrapping || isRefreshingSheet}
            isGenerating={isGeneratingSlides}
            onEdit={handleEditEntry}
            onDelete={handleDeleteEntry}
            onGenerateSingleSlide={(entry) => void handleGenerateSingleRowSlide(entry)}
            onGenerateAllSlides={() => void handleGenerateAllSlides()}
            onGoToForm={() => setActiveTab('form')}
          />
        )}

        {activeTab === 'form' && (
          <div className="grid gap-6 lg:grid-cols-12 lg:items-stretch">
            <form
              onSubmit={handleFormSubmit}
              className="lg:col-span-7 flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-6"
            >
              <div className="space-y-6">
                <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      {editingEntry
                        ? `Editing row ${editingEntry.rowNumber}`
                        : 'New Building Entry'}
                    </h2>
                    <p className="mt-1 text-xs text-slate-600">
                      Enter the PO name and add up to three building photos. Saves directly to
                      columns <span className="font-mono">A:D</span>.
                    </p>
                  </div>
                  {editingEntry && (
                    <button
                      type="button"
                      onClick={handleCancelEdit}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      <span>Cancel edit</span>
                    </button>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="po-name-input"
                    className="block text-sm font-semibold text-slate-900"
                  >
                    PO Name
                    <span className="ml-1.5 font-mono text-xs font-normal text-slate-500">
                      POName
                    </span>
                  </label>
                  <input
                    id="po-name-input"
                    type="text"
                    required
                    value={draft.poName}
                    onChange={(e) => {
                      setDraft((prev) => ({ ...prev, poName: e.target.value }));
                      if (formError) setFormError(null);
                    }}
                    placeholder="e.g. GPO Lahore — Mall Road Branch"
                    className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600"
                  />
                </div>

                {token && (
                  <div className="grid gap-4 sm:grid-cols-3">
                    <ImageSlotInput
                      slotLabel="Pic1"
                      displayLabel="Picture 1"
                      value={draft.pic1}
                      poName={draft.poName}
                      token={token}
                      onChange={(nextUrl) =>
                        setDraft((prev) => ({ ...prev, pic1: nextUrl }))
                      }
                      onUnauthorized={handleUnauthorized}
                      onUploadingChange={(busy) =>
                        setUploadingCount((c) => Math.max(0, c + (busy ? 1 : -1)))
                      }
                    />
                    <ImageSlotInput
                      slotLabel="Pic2"
                      displayLabel="Picture 2"
                      value={draft.pic2}
                      poName={draft.poName}
                      token={token}
                      onChange={(nextUrl) =>
                        setDraft((prev) => ({ ...prev, pic2: nextUrl }))
                      }
                      onUnauthorized={handleUnauthorized}
                      onUploadingChange={(busy) =>
                        setUploadingCount((c) => Math.max(0, c + (busy ? 1 : -1)))
                      }
                    />
                    <ImageSlotInput
                      slotLabel="Pic3"
                      displayLabel="Picture 3"
                      value={draft.pic3}
                      poName={draft.poName}
                      token={token}
                      onChange={(nextUrl) =>
                        setDraft((prev) => ({ ...prev, pic3: nextUrl }))
                      }
                      onUnauthorized={handleUnauthorized}
                      onUploadingChange={(busy) =>
                        setUploadingCount((c) => Math.max(0, c + (busy ? 1 : -1)))
                      }
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                  <div className="text-xs text-slate-600">
                    <span className="font-semibold text-slate-800">Sheet display format:</span>{' '}
                    {storeAsFormula
                      ? 'Saves =IMAGE("url") so thumbnails render inside sheet cells.'
                      : 'Saves plain HTTPS URLs inside sheet cells.'}
                  </div>
                  <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5 text-[11px] font-medium">
                    <button
                      type="button"
                      onClick={() => setStoreAsFormula(true)}
                      className={`rounded px-2.5 py-1 transition-colors whitespace-nowrap ${
                        storeAsFormula
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      In-cell image
                    </button>
                    <button
                      type="button"
                      onClick={() => setStoreAsFormula(false)}
                      className={`rounded px-2.5 py-1 transition-colors whitespace-nowrap ${
                        !storeAsFormula
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Plain URL
                    </button>
                  </div>
                </div>

                {formError && (
                  <p className="text-xs font-medium text-red-700" role="alert">
                    {formError}
                  </p>
                )}
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5">
                <button
                  type="button"
                  onClick={() => {
                    setDraft(EMPTY_DRAFT);
                    setEditingEntry(null);
                    setFormError(null);
                  }}
                  disabled={isSaving || uploadingCount > 0}
                  className="text-xs font-semibold text-slate-500 transition-colors hover:text-slate-800 disabled:opacity-50"
                >
                  Clear form
                </button>

                <button
                  type="submit"
                  disabled={isSaving || uploadingCount > 0}
                  className="inline-flex items-center gap-2 rounded-md bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                >
                  {isSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
                  ) : (
                    <Save className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {uploadingCount > 0
                      ? 'Uploading photo…'
                      : isSaving
                      ? 'Saving…'
                      : editingEntry
                      ? `Update Row ${editingEntry.rowNumber}`
                      : 'Save Entry to Sheet'}
                  </span>
                </button>
              </div>
            </form>

            <div className="lg:col-span-5">
              <SlidePreviewCard
                draft={draft}
                entriesCount={entries.length}
                isGenerating={isGeneratingSlides}
                progressText={generationProgress}
                deckTitle={deckTitle}
                onDeckTitleChange={setDeckTitle}
                onGenerateAllSlides={() => void handleGenerateAllSlides()}
                onGenerateCurrentSlide={() => void handleGenerateCurrentEntrySlide()}
                hasSheet={Boolean(sheetInfo)}
                editingEntry={editingEntry}
              />
            </div>
          </div>
        )}

        {activeTab === 'slides' && (
          <SlideDecksView
            decks={decks}
            isLoading={isRefreshingDecks}
            isGenerating={isGeneratingSlides}
            entriesCount={entries.length}
            onRefresh={() => void handleRefreshDecks()}
            onGenerateAllSlides={() => void handleGenerateAllSlides()}
            onDeleteDeck={handleDeleteDeck}
          />
        )}

        {activeTab === 'setup' && (
          <PublicSetupPanel sheetUrl={sheetInfo?.spreadsheetUrl} />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4 text-xs text-slate-500">
          <span>
            BuildingPictures · Owner Admin (Google Sheets, Drive &amp; Slides)
          </span>
          <span className="font-mono">Columns: POName · Pic1 · Pic2 · Pic3</span>
        </div>
      </footer>

      <ConfirmModal
        dialog={confirmDialog}
        onClose={() => setConfirmDialog(null)}
      />
    </div>
  );
}

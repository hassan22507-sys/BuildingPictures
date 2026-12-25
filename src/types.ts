export type WorkspaceTab = 'sheet' | 'form' | 'slides' | 'setup';

export interface BuildingEntry {
  rowNumber: number; // 1-indexed spreadsheet row number (row 1 is header, data starts at 2)
  poName: string;
  pic1: string;
  pic2: string;
  pic3: string;
  pic1Raw?: string;
  pic2Raw?: string;
  pic3Raw?: string;
}

export interface SheetInfo {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  sheetTitle: string;
  sheetId: number;
  hasValidHeaders: boolean;
}

export interface SlideDeckItem {
  id: string;
  name: string;
  url: string;
  createdTime?: string;
  modifiedTime?: string;
}

export interface SlideGenerationResult {
  presentationId: string;
  presentationUrl: string;
  title: string;
  slidesCreated: number;
  imagesEmbedded: number;
  failedImages: Array<{ poName: string; slot: 'Pic1' | 'Pic2' | 'Pic3'; url: string }>;
}

export interface ConfirmDialogState {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  variant: 'primary' | 'danger';
  details?: string[];
  onConfirm: () => Promise<void> | void;
}

export interface NoticeBanner {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  message: string;
  actionLabel?: string;
  actionUrl?: string;
}

export interface EntryDraft {
  poName: string;
  pic1: string;
  pic2: string;
  pic3: string;
}

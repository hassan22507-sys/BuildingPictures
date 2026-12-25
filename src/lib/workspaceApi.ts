import type {
  BuildingEntry,
  EntryDraft,
  SheetInfo,
  SlideDeckItem,
  SlideGenerationResult,
} from '../types';

export const SHEET_NAME = 'BuildingPictures';
export const ASSETS_FOLDER_NAME = 'BuildingPictures Assets';
export const REQUIRED_HEADERS = ['POName', 'Pic1', 'Pic2', 'Pic3'] as const;

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function googleFetch<T>(
  url: string,
  token: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(url, { ...options, headers });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const errorBody = await response.json();
      if (errorBody?.error?.message) {
        message = errorBody.error.message;
      }
    } catch {
      // Ignore JSON parsing failure for non-JSON error responses.
    }
    throw new ApiError(message, response.status);
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return response.json() as Promise<T>;
}

/**
 * Extracts a direct URL from either a raw URL string or a Google Sheets =IMAGE("...") formula.
 */
export function extractImageUrl(rawValue: string | undefined | null): string {
  if (!rawValue) return '';
  const trimmed = String(rawValue).trim();
  if (!trimmed) return '';

  // Match =IMAGE("url") or =IMAGE('url', mode...)
  const formulaMatch = trimmed.match(/^=\s*IMAGE\s*\(\s*["']([^"']+)["']/i);
  if (formulaMatch?.[1]) {
    return formulaMatch[1].trim();
  }

  return trimmed;
}

export function isValidHttpUrl(value: string): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Formats a URL as a Google Sheets =IMAGE("url") formula so photos render directly inside cells.
 */
export function formatCellValue(urlOrEmpty: string, storeAsFormula: boolean): string {
  const clean = extractImageUrl(urlOrEmpty);
  if (!clean) return '';
  if (!storeAsFormula || !isValidHttpUrl(clean)) return clean;
  const escaped = clean.replace(/"/g, '""');
  return `=IMAGE("${escaped}")`;
}

/**
 * Attempts to extract a Google Drive file ID from common Drive image URL formats.
 */
export function extractDriveFileId(url: string): string | null {
  const patterns = [
    /drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/,
    /drive\.google\.com\/uc\?[^#]*id=([a-zA-Z0-9_-]+)/,
    /drive\.google\.com\/thumbnail\?[^#]*id=([a-zA-Z0-9_-]+)/,
    /lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/,
  ];
  for (const regex of patterns) {
    const match = url.match(regex);
    if (match?.[1]) return match[1];
  }
  return null;
}

/**
 * Returns a clean browser-friendly display URL (normalizing Google Drive view links).
 */
export function getDisplayImageUrl(rawUrl: string): string {
  const url = extractImageUrl(rawUrl);
  if (!url) return '';
  const fileId = extractDriveFileId(url);
  if (fileId) {
    return `https://lh3.googleusercontent.com/d/${fileId}=w1000`;
  }
  return url;
}

/**
 * Returns ordered candidate URLs for Google Slides createImage requests.
 */
function getSlidesCandidateUrls(rawUrl: string): string[] {
  const clean = extractImageUrl(rawUrl);
  if (!isValidHttpUrl(clean)) return [];
  const fileId = extractDriveFileId(clean);
  if (fileId) {
    return Array.from(
      new Set([
        `https://lh3.googleusercontent.com/d/${fileId}=w1600`,
        `https://drive.google.com/uc?export=view&id=${fileId}`,
        `https://drive.google.com/thumbnail?id=${fileId}&sz=w1600`,
        clean,
      ])
    );
  }
  return [clean];
}

// ---------------------------------------------------------------------------
// Google Drive helpers
// ---------------------------------------------------------------------------

export async function findBuildingPicturesSheet(token: string): Promise<SheetInfo | null> {
  const query = encodeURIComponent(
    `name = '${SHEET_NAME}' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`
  );
  const data = await googleFetch<{
    files: Array<{ id: string; name: string; webViewLink?: string }>;
  }>(
    `https://www.googleapis.com/drive/v3/files?q=${query}&orderBy=modifiedTime desc&pageSize=10&fields=files(id,name,webViewLink)`,
    token
  );

  const file = data.files?.[0];
  if (!file) return null;

  return fetchSheetInfo(token, file.id);
}

export async function findOrCreateAssetsFolder(token: string): Promise<string> {
  const query = encodeURIComponent(
    `name = '${ASSETS_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const search = await googleFetch<{ files: Array<{ id: string }> }>(
    `https://www.googleapis.com/drive/v3/files?q=${query}&pageSize=5&fields=files(id)`,
    token
  );

  if (search.files?.[0]?.id) {
    return search.files[0].id;
  }

  const created = await googleFetch<{ id: string }>(
    'https://www.googleapis.com/drive/v3/files?fields=id',
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: ASSETS_FOLDER_NAME,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    }
  );
  return created.id;
}

/**
 * Uploads an image file to Google Drive inside "BuildingPictures Assets"
 * and enables link-sharing read access so Google Sheets =IMAGE() and
 * Google Slides createImage can fetch and display the image.
 */
export async function uploadImageToDrive(
  token: string,
  file: File,
  poName: string,
  slotLabel: 'Pic1' | 'Pic2' | 'Pic3'
): Promise<{ fileId: string; imageUrl: string; fileName: string }> {
  const folderId = await findOrCreateAssetsFolder(token);
  const safePo = (poName.trim() || 'entry')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 40);
  const extMatch = file.name.match(/\.[a-zA-Z0-9]+$/);
  const ext = extMatch ? extMatch[0].toLowerCase() : '.jpg';
  const fileName = `${safePo}_${slotLabel}_${Date.now()}${ext}`;

  const metadata = {
    name: fileName,
    mimeType: file.type || 'image/jpeg',
    parents: [folderId],
  };

  const formData = new FormData();
  formData.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  );
  formData.append('file', file);

  const uploaded = await googleFetch<{ id: string; name: string }>(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name',
    token,
    {
      method: 'POST',
      body: formData,
    }
  );

  // Grant read access by link so Google Sheets & Google Slides can embed the image.
  await googleFetch(
    `https://www.googleapis.com/drive/v3/files/${uploaded.id}/permissions`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'reader',
        type: 'anyone',
      }),
    }
  );

  return {
    fileId: uploaded.id,
    imageUrl: `https://lh3.googleusercontent.com/d/${uploaded.id}=w1600`,
    fileName: uploaded.name,
  };
}

export async function listGeneratedDecks(token: string): Promise<SlideDeckItem[]> {
  const query = encodeURIComponent(
    `mimeType = 'application/vnd.google-apps.presentation' and trashed = false`
  );
  const data = await googleFetch<{
    files: Array<{
      id: string;
      name: string;
      webViewLink?: string;
      createdTime?: string;
      modifiedTime?: string;
    }>;
  }>(
    `https://www.googleapis.com/drive/v3/files?q=${query}&orderBy=createdTime desc&pageSize=30&fields=files(id,name,webViewLink,createdTime,modifiedTime)`,
    token
  );

  return (data.files ?? []).map((f) => ({
    id: f.id,
    name: f.name,
    url: f.webViewLink || `https://docs.google.com/presentation/d/${f.id}/edit`,
    createdTime: f.createdTime,
    modifiedTime: f.modifiedTime,
  }));
}

export async function deleteDriveFile(token: string, fileId: string): Promise<void> {
  await googleFetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, token, {
    method: 'DELETE',
  });
}

// ---------------------------------------------------------------------------
// Google Sheets helpers
// ---------------------------------------------------------------------------

interface SpreadsheetMetadataResponse {
  spreadsheetId: string;
  spreadsheetUrl?: string;
  properties?: { title?: string };
  sheets?: Array<{
    properties?: {
      sheetId?: number;
      title?: string;
    };
  }>;
}

export async function fetchSheetInfo(
  token: string,
  spreadsheetId: string
): Promise<SheetInfo> {
  const meta = await googleFetch<SpreadsheetMetadataResponse>(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title)`,
    token
  );

  const firstSheet = meta.sheets?.[0]?.properties;
  const sheetTitle = firstSheet?.title || 'Sheet1';
  const sheetId = firstSheet?.sheetId ?? 0;

  const headerRange = encodeURIComponent(`${sheetTitle}!A1:D1`);
  const headerResp = await googleFetch<{ values?: string[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${headerRange}`,
    token
  );
  const firstRow = headerResp.values?.[0] ?? [];
  const hasValidHeaders = REQUIRED_HEADERS.every(
    (expected, idx) => (firstRow[idx] || '').trim().toLowerCase() === expected.toLowerCase()
  );

  return {
    spreadsheetId: meta.spreadsheetId,
    spreadsheetUrl:
      meta.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${meta.spreadsheetId}/edit`,
    title: meta.properties?.title || SHEET_NAME,
    sheetTitle,
    sheetId,
    hasValidHeaders,
  };
}

export async function createBuildingPicturesSheet(token: string): Promise<SheetInfo> {
  const created = await googleFetch<SpreadsheetMetadataResponse>(
    'https://sheets.googleapis.com/v4/spreadsheets',
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        properties: { title: SHEET_NAME },
        sheets: [
          {
            properties: {
              title: 'Entries',
              gridProperties: {
                rowCount: 200,
                columnCount: 4,
                frozenRowCount: 1,
              },
            },
          },
        ],
      }),
    }
  );

  const spreadsheetId = created.spreadsheetId;
  const firstSheet = created.sheets?.[0]?.properties;
  const sheetId = firstSheet?.sheetId ?? 0;
  const sheetTitle = firstSheet?.title || 'Entries';

  await initializeHeadersAndFormatting(token, spreadsheetId, sheetId, sheetTitle);

  return {
    spreadsheetId,
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    title: SHEET_NAME,
    sheetTitle,
    sheetId,
    hasValidHeaders: true,
  };
}

export async function initializeHeadersAndFormatting(
  token: string,
  spreadsheetId: string,
  sheetId: number,
  sheetTitle: string
): Promise<void> {
  const headerRange = encodeURIComponent(`${sheetTitle}!A1:D1`);
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${headerRange}?valueInputOption=RAW`,
    token,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        values: [[...REQUIRED_HEADERS]],
      }),
    }
  );

  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requests: [
          // Style header row
          {
            repeatCell: {
              range: {
                sheetId,
                startRowIndex: 0,
                endRowIndex: 1,
                startColumnIndex: 0,
                endColumnIndex: 4,
              },
              cell: {
                userEnteredFormat: {
                  backgroundColor: { red: 0.06, green: 0.09, blue: 0.16 },
                  textFormat: {
                    foregroundColor: { red: 1, green: 1, blue: 1 },
                    fontSize: 11,
                    bold: true,
                  },
                  horizontalAlignment: 'LEFT',
                  verticalAlignment: 'MIDDLE',
                  padding: { top: 8, bottom: 8, left: 10, right: 10 },
                },
              },
              fields:
                'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment,verticalAlignment,padding)',
            },
          },
          // Freeze header row
          {
            updateSheetProperties: {
              properties: {
                sheetId,
                gridProperties: { frozenRowCount: 1 },
              },
              fields: 'gridProperties.frozenRowCount',
            },
          },
          // Column A width (POName)
          {
            updateDimensionProperties: {
              range: { sheetId, dimension: 'COLUMNS', startIndex: 0, endIndex: 1 },
              properties: { pixelSize: 250 },
              fields: 'pixelSize',
            },
          },
          // Columns B-D width (Pic1, Pic2, Pic3)
          {
            updateDimensionProperties: {
              range: { sheetId, dimension: 'COLUMNS', startIndex: 1, endIndex: 4 },
              properties: { pixelSize: 220 },
              fields: 'pixelSize',
            },
          },
          // Header row height
          {
            updateDimensionProperties: {
              range: { sheetId, dimension: 'ROWS', startIndex: 0, endIndex: 1 },
              properties: { pixelSize: 42 },
              fields: 'pixelSize',
            },
          },
          // Comfortable row height for embedded building photos
          {
            updateDimensionProperties: {
              range: { sheetId, dimension: 'ROWS', startIndex: 1, endIndex: 100 },
              properties: { pixelSize: 110 },
              fields: 'pixelSize',
            },
          },
          // Vertically align data cells
          {
            repeatCell: {
              range: {
                sheetId,
                startRowIndex: 1,
                endRowIndex: 100,
                startColumnIndex: 0,
                endColumnIndex: 4,
              },
              cell: {
                userEnteredFormat: {
                  verticalAlignment: 'MIDDLE',
                  wrapStrategy: 'WRAP',
                },
              },
              fields: 'userEnteredFormat(verticalAlignment,wrapStrategy)',
            },
          },
        ],
      }),
    }
  );
}

export async function fetchSheetEntries(
  token: string,
  spreadsheetId: string,
  sheetTitle: string
): Promise<BuildingEntry[]> {
  const range = encodeURIComponent(`${sheetTitle}!A2:D1000`);
  const resp = await googleFetch<{ values?: string[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}?valueRenderOption=FORMULA`,
    token
  );

  const rows = resp.values ?? [];
  const entries: BuildingEntry[] = [];

  rows.forEach((row, index) => {
    const poName = String(row[0] ?? '').trim();
    const pic1Raw = String(row[1] ?? '').trim();
    const pic2Raw = String(row[2] ?? '').trim();
    const pic3Raw = String(row[3] ?? '').trim();

    if (!poName && !pic1Raw && !pic2Raw && !pic3Raw) return;

    entries.push({
      rowNumber: index + 2,
      poName,
      pic1: extractImageUrl(pic1Raw),
      pic2: extractImageUrl(pic2Raw),
      pic3: extractImageUrl(pic3Raw),
      pic1Raw,
      pic2Raw,
      pic3Raw,
    });
  });

  return entries;
}

export async function appendSheetEntry(
  token: string,
  sheet: SheetInfo,
  draft: EntryDraft,
  storeAsFormula: boolean
): Promise<void> {
  const range = encodeURIComponent(`${sheet.sheetTitle}!A:D`);
  const valueInputOption = storeAsFormula ? 'USER_ENTERED' : 'RAW';

  const values = [
    [
      draft.poName.trim(),
      formatCellValue(draft.pic1, storeAsFormula),
      formatCellValue(draft.pic2, storeAsFormula),
      formatCellValue(draft.pic3, storeAsFormula),
    ],
  ];

  const appendResp = await googleFetch<{
    updates?: { updatedRange?: string };
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${sheet.spreadsheetId}/values/${range}:append?valueInputOption=${valueInputOption}&insertDataOption=INSERT_ROWS`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ values }),
    }
  );

  // Ensure the newly appended row has comfortable height for =IMAGE() display.
  const updatedRange = appendResp.updates?.updatedRange || '';
  const rowMatch = updatedRange.match(/![A-Z]+(\d+):/);
  if (rowMatch?.[1]) {
    const rowIdx = Number(rowMatch[1]) - 1;
    if (rowIdx >= 1) {
      await googleFetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${sheet.spreadsheetId}:batchUpdate`,
        token,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            requests: [
              {
                updateDimensionProperties: {
                  range: {
                    sheetId: sheet.sheetId,
                    dimension: 'ROWS',
                    startIndex: rowIdx,
                    endIndex: rowIdx + 1,
                  },
                  properties: { pixelSize: 110 },
                  fields: 'pixelSize',
                },
              },
            ],
          }),
        }
      ).catch(() => {
        // Non-critical styling failure should not block a saved entry.
      });
    }
  }
}

export async function updateSheetEntry(
  token: string,
  sheet: SheetInfo,
  rowNumber: number,
  draft: EntryDraft,
  storeAsFormula: boolean
): Promise<void> {
  const range = encodeURIComponent(`${sheet.sheetTitle}!A${rowNumber}:D${rowNumber}`);
  const valueInputOption = storeAsFormula ? 'USER_ENTERED' : 'RAW';

  const values = [
    [
      draft.poName.trim(),
      formatCellValue(draft.pic1, storeAsFormula),
      formatCellValue(draft.pic2, storeAsFormula),
      formatCellValue(draft.pic3, storeAsFormula),
    ],
  ];

  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${sheet.spreadsheetId}/values/${range}?valueInputOption=${valueInputOption}`,
    token,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ values }),
    }
  );
}

export async function deleteSheetRow(
  token: string,
  sheet: SheetInfo,
  rowNumber: number
): Promise<void> {
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${sheet.spreadsheetId}:batchUpdate`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId: sheet.sheetId,
                dimension: 'ROWS',
                startIndex: rowNumber - 1,
                endIndex: rowNumber,
              },
            },
          },
        ],
      }),
    }
  );
}

// ---------------------------------------------------------------------------
// Google Slides generation (16:9 widescreen, 720 x 405 PT)
// ---------------------------------------------------------------------------

function makeUid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function buildTextRequests(
  objectId: string,
  pageObjectId: string,
  text: string,
  x: number,
  y: number,
  w: number,
  h: number,
  fontSize: number,
  colorRgb: { red: number; green: number; blue: number },
  bold = false,
  fontFamily = 'Plus Jakarta Sans',
  align: 'START' | 'CENTER' | 'END' = 'START'
): object[] {
  return [
    {
      createShape: {
        objectId,
        shapeType: 'TEXT_BOX',
        elementProperties: {
          pageObjectId,
          size: {
            width: { magnitude: w, unit: 'PT' },
            height: { magnitude: h, unit: 'PT' },
          },
          transform: {
            scaleX: 1,
            scaleY: 1,
            translateX: x,
            translateY: y,
            unit: 'PT',
          },
        },
      },
    },
    {
      insertText: {
        objectId,
        insertionIndex: 0,
        text,
      },
    },
    {
      updateTextStyle: {
        objectId,
        textRange: { type: 'ALL' },
        style: {
          fontFamily,
          fontSize: { magnitude: fontSize, unit: 'PT' },
          bold,
          foregroundColor: { opaqueColor: { rgbColor: colorRgb } },
        },
        fields: 'fontFamily,fontSize,bold,foregroundColor',
      },
    },
    {
      updateParagraphStyle: {
        objectId,
        textRange: { type: 'ALL' },
        style: {
          alignment: align,
        },
        fields: 'alignment',
      },
    },
  ];
}

function buildRectRequest(
  objectId: string,
  pageObjectId: string,
  x: number,
  y: number,
  w: number,
  h: number,
  fillRgb: { red: number; green: number; blue: number },
  borderRgb?: { red: number; green: number; blue: number }
): object[] {
  return [
    {
      createShape: {
        objectId,
        shapeType: 'RECTANGLE',
        elementProperties: {
          pageObjectId,
          size: {
            width: { magnitude: w, unit: 'PT' },
            height: { magnitude: h, unit: 'PT' },
          },
          transform: {
            scaleX: 1,
            scaleY: 1,
            translateX: x,
            translateY: y,
            unit: 'PT',
          },
        },
      },
    },
    {
      updateShapeProperties: {
        objectId,
        shapeProperties: {
          shapeBackgroundFill: {
            solidFill: { color: { rgbColor: fillRgb } },
          },
          outline: borderRgb
            ? {
                outlineFill: { solidFill: { color: { rgbColor: borderRgb } } },
                weight: { magnitude: 0.75, unit: 'PT' },
                propertyState: 'RENDERED',
              }
            : {
                propertyState: 'NOT_RENDERED',
              },
        },
        fields: 'shapeBackgroundFill.solidFill.color,outline',
      },
    },
  ];
}

export async function generateSlidesPresentation(
  token: string,
  entries: BuildingEntry[],
  deckTitle: string,
  options: {
    includeCoverSlide?: boolean;
    onProgress?: (label: string, completed: number, total: number) => void;
  } = {}
): Promise<SlideGenerationResult> {
  const { includeCoverSlide = entries.length > 1, onProgress } = options;

  onProgress?.('Creating presentation…', 0, entries.length + 1);

  const created = await googleFetch<{
    presentationId: string;
    slides?: Array<{ objectId: string }>;
  }>('https://slides.googleapis.com/v1/presentations', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: deckTitle }),
  });

  const presentationId = created.presentationId;
  const defaultSlideId = created.slides?.[0]?.objectId;

  const structureRequests: object[] = [];

  const navy = { red: 0.059, green: 0.09, blue: 0.165 };
  const cobalt = { red: 0.114, green: 0.306, blue: 0.847 };
  const canvasLight = { red: 0.973, green: 0.98, blue: 0.988 };
  const white = { red: 1, green: 1, blue: 1 };
  const slateMuted = { red: 0.392, green: 0.455, blue: 0.545 };
  const borderLight = { red: 0.886, green: 0.91, blue: 0.941 };
  const frameBg = { red: 0.945, green: 0.961, blue: 0.976 };

  // Create Cover Slide if requested
  if (includeCoverSlide) {
    const coverId = makeUid('cover');
    structureRequests.push(
      {
        createSlide: {
          objectId: coverId,
          insertionIndex: 0,
          slideLayoutReference: { predefinedLayout: 'BLANK' },
        },
      },
      {
        updatePageProperties: {
          objectId: coverId,
          pageProperties: {
            pageBackgroundFill: { solidFill: { color: { rgbColor: navy } } },
          },
          fields: 'pageBackgroundFill.solidFill.color',
        },
      },
      ...buildRectRequest(makeUid('cband'), coverId, 0, 0, 12, 405, cobalt),
      ...buildTextRequests(
        makeUid('ckick'),
        coverId,
        'BuildingPictures Report',
        56,
        118,
        560,
        28,
        13,
        { red: 0.58, green: 0.72, blue: 0.98 },
        true,
        'DM Sans'
      ),
      ...buildTextRequests(
        makeUid('ctitle'),
        coverId,
        deckTitle,
        56,
        148,
        610,
        78,
        30,
        white,
        true,
        'Plus Jakarta Sans'
      ),
      ...buildTextRequests(
        makeUid('csub'),
        coverId,
        `${entries.length} purchase order ${
          entries.length === 1 ? 'entry' : 'entries'
        } synced from Google Sheet "${SHEET_NAME}" · Generated ${new Date().toLocaleDateString()}`,
        56,
        240,
        580,
        36,
        13,
        { red: 0.796, green: 0.835, blue: 0.882 },
        false,
        'DM Sans'
      )
    );
  }

  // Create one blank slide per BuildingPictures entry
  interface ImageTask {
    pageObjectId: string;
    poName: string;
    slot: 'Pic1' | 'Pic2' | 'Pic3';
    rawUrl: string;
    x: number;
    y: number;
    w: number;
    h: number;
  }

  const imageTasks: ImageTask[] = [];
  const startIndex = includeCoverSlide ? 1 : 0;

  entries.forEach((entry, idx) => {
    const slideId = makeUid(`entry_${idx}`);
    const labelPo = entry.poName || `Row ${entry.rowNumber}`;

    structureRequests.push(
      {
        createSlide: {
          objectId: slideId,
          insertionIndex: startIndex + idx,
          slideLayoutReference: { predefinedLayout: 'BLANK' },
        },
      },
      {
        updatePageProperties: {
          objectId: slideId,
          pageProperties: {
            pageBackgroundFill: { solidFill: { color: { rgbColor: canvasLight } } },
          },
          fields: 'pageBackgroundFill.solidFill.color',
        },
      },
      // Top header bar
      ...buildRectRequest(makeUid('hbar'), slideId, 0, 0, 720, 62, white, borderLight),
      ...buildRectRequest(makeUid('hrule'), slideId, 0, 62, 720, 2, cobalt),
      ...buildTextRequests(
        makeUid('po'),
        slideId,
        labelPo,
        28,
        15,
        500,
        34,
        18,
        navy,
        true,
        'Plus Jakarta Sans'
      ),
      ...buildTextRequests(
        makeUid('meta'),
        slideId,
        `Slide ${idx + 1} of ${entries.length} · Row ${entry.rowNumber}`,
        535,
        21,
        157,
        24,
        10,
        slateMuted,
        false,
        'JetBrains Mono',
        'END'
      )
    );

    // 3 evenly spaced photo cards across 720pt width:
    // Margin: 28pt left/right => 664pt inner width; 2 gaps of 16pt => each slot 210pt wide.
    const slotConfigs: Array<{ slot: 'Pic1' | 'Pic2' | 'Pic3'; label: string; rawUrl: string }> = [
      { slot: 'Pic1', label: 'Pic 1', rawUrl: entry.pic1 },
      { slot: 'Pic2', label: 'Pic 2', rawUrl: entry.pic2 },
      { slot: 'Pic3', label: 'Pic 3', rawUrl: entry.pic3 },
    ];

    const slotW = 210;
    const gap = 17;
    const frameY = 86;
    const frameH = 258;

    slotConfigs.forEach((slotCfg, sIdx) => {
      const frameX = 28 + sIdx * (slotW + gap);
      structureRequests.push(
        ...buildRectRequest(
          makeUid('card'),
          slideId,
          frameX,
          frameY,
          slotW,
          frameH,
          white,
          borderLight
        ),
        ...buildRectRequest(
          makeUid('well'),
          slideId,
          frameX + 8,
          frameY + 8,
          slotW - 16,
          frameH - 42,
          frameBg
        ),
        ...buildTextRequests(
          makeUid('cap'),
          slideId,
          slotCfg.label,
          frameX + 10,
          frameY + frameH - 28,
          slotW - 20,
          20,
          10,
          slateMuted,
          true,
          'DM Sans',
          'CENTER'
        )
      );

      if (slotCfg.rawUrl && isValidHttpUrl(extractImageUrl(slotCfg.rawUrl))) {
        imageTasks.push({
          pageObjectId: slideId,
          poName: labelPo,
          slot: slotCfg.slot,
          rawUrl: slotCfg.rawUrl,
          x: frameX + 10,
          y: frameY + 10,
          w: slotW - 20,
          h: frameH - 46,
        });
      } else {
        structureRequests.push(
          ...buildTextRequests(
            makeUid('empty'),
            slideId,
            'No image provided',
            frameX + 16,
            frameY + 102,
            slotW - 32,
            24,
            10,
            slateMuted,
            false,
            'DM Sans',
            'CENTER'
          )
        );
      }
    });

    // Footer bar
    structureRequests.push(
      ...buildTextRequests(
        makeUid('ftr'),
        slideId,
        `Source: Google Sheet "${SHEET_NAME}" · Columns: POName, Pic1, Pic2, Pic3`,
        28,
        368,
        664,
        22,
        9,
        slateMuted,
        false,
        'DM Sans',
        'START'
      )
    );
  });

  // Delete the initial empty default slide created by Google Slides
  if (defaultSlideId) {
    structureRequests.push({
      deleteObject: { objectId: defaultSlideId },
    });
  }

  onProgress?.('Building slide layouts…', 1, entries.length + 1);

  await googleFetch(
    `https://slides.googleapis.com/v1/presentations/${presentationId}:batchUpdate`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requests: structureRequests }),
    }
  );

  // Embed images individually so a single unreachable URL never breaks the whole deck.
  let imagesEmbedded = 0;
  const failedImages: SlideGenerationResult['failedImages'] = [];

  for (let i = 0; i < imageTasks.length; i++) {
    const task = imageTasks[i];
    onProgress?.(
      `Embedding ${task.slot} for ${task.poName} (${i + 1}/${imageTasks.length})…`,
      Math.min(entries.length + 1, 1 + Math.floor(((i + 1) / Math.max(1, imageTasks.length)) * entries.length)),
      entries.length + 1
    );

    const candidates = getSlidesCandidateUrls(task.rawUrl);
    let inserted = false;

    for (const candidateUrl of candidates) {
      try {
        await googleFetch(
          `https://slides.googleapis.com/v1/presentations/${presentationId}:batchUpdate`,
          token,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              requests: [
                {
                  createImage: {
                    objectId: makeUid('img'),
                    url: candidateUrl,
                    elementProperties: {
                      pageObjectId: task.pageObjectId,
                      size: {
                        width: { magnitude: task.w, unit: 'PT' },
                        height: { magnitude: task.h, unit: 'PT' },
                      },
                      transform: {
                        scaleX: 1,
                        scaleY: 1,
                        translateX: task.x,
                        translateY: task.y,
                        unit: 'PT',
                      },
                    },
                  },
                },
              ],
            }),
          }
        );
        inserted = true;
        imagesEmbedded++;
        break;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          throw err;
        }
        // Try next candidate URL
      }
    }

    if (!inserted) {
      failedImages.push({
        poName: task.poName,
        slot: task.slot,
        url: task.rawUrl,
      });
      // Place clean fallback note inside the image frame on the slide
      await googleFetch(
        `https://slides.googleapis.com/v1/presentations/${presentationId}:batchUpdate`,
        token,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            requests: buildTextRequests(
              makeUid('imgerr'),
              task.pageObjectId,
              'Image could not be fetched\nby Google Slides',
              task.x + 8,
              task.y + task.h / 2 - 18,
              task.w - 16,
              36,
              9,
              slateMuted,
              false,
              'DM Sans',
              'CENTER'
            ),
          }),
        }
      ).catch(() => {});
    }
  }

  return {
    presentationId,
    presentationUrl: `https://docs.google.com/presentation/d/${presentationId}/edit`,
    title: deckTitle,
    slidesCreated: entries.length + (includeCoverSlide ? 1 : 0),
    imagesEmbedded,
    failedImages,
  };
}

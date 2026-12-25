export const APPS_SCRIPT_CODE = `/**
 * BuildingPictures — Google Apps Script Web App
 * Runs under YOUR Google account so Post Offices can upload photos
 * without signing in with Google. Zero database required.
 *
 * Setup:
 * 1. Open your "BuildingPictures" Google Sheet -> Extensions -> Apps Script.
 * 2. Replace everything in Code.gs with this script and click Save.
 * 3. Click Deploy -> New deployment -> Select type: Web app.
 * 4. Set "Execute as: Me" and "Who has access: Anyone".
 * 5. Click Deploy, authorize once, and copy the /exec Web App URL into APPS_SCRIPT_URL.
 */

const SHEET_NAME = 'BuildingPictures';
const TAB_NAME = 'Entries';
const FOLDER_NAME = 'BuildingPictures Assets';
const HEADERS = ['POName', 'Pic1', 'Pic2', 'Pic3'];

// Optional: set the same value as APPS_SCRIPT_SHARED_SECRET in your app Secrets.
const SHARED_SECRET = '';

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('BuildingPictures')
    .addItem('Generate Google Slides Deck', 'generateSlidesFromSheet')
    .addToUi();
}

function doGet() {
  return jsonResponse({ ok: true, service: 'BuildingPictures Intake' });
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const data = JSON.parse(raw);

    if (SHARED_SECRET && data.secret !== SHARED_SECRET) {
      return jsonResponse({ ok: false, error: 'Unauthorized request.' });
    }

    if (data.action === 'generateSlides') {
      const deck = generateSlidesFromSheet();
      return jsonResponse({ ok: true, presentationUrl: deck.url, title: deck.title, slidesCreated: deck.count });
    }

    const poName = String(data.poName || '').trim();
    if (!poName) {
      return jsonResponse({ ok: false, error: 'Post Office Name is required.' });
    }

    const ss = getOrCreateSpreadsheet();
    const sheet = getOrCreateTab(ss);
    const folder = getOrCreateFolder(FOLDER_NAME);
    const storeAsFormula = data.storeAsFormula !== false;

    const slots = [
      { key: 'pic1', label: 'Pic1' },
      { key: 'pic2', label: 'Pic2' },
      { key: 'pic3', label: 'Pic3' },
    ];

    let uploadedCount = 0;
    const cellValues = [poName];

    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      const payload = data[slot.key];
      const url = resolveSlotUrl(payload, folder, poName, slot.label);
      if (url) uploadedCount++;
      cellValues.push(formatSheetCell(url, storeAsFormula));
    }

    sheet.appendRow(cellValues);
    const newRow = sheet.getLastRow();
    sheet.setRowHeight(newRow, 110);
    sheet.getRange(newRow, 1, 1, 4).setVerticalAlignment('middle').setWrap(true);

    return jsonResponse({
      ok: true,
      rowNumber: newRow,
      uploadedCount: uploadedCount,
      spreadsheetUrl: ss.getUrl(),
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function resolveSlotUrl(slot, folder, poName, slotLabel) {
  if (!slot) return '';
  if (slot.kind === 'url') {
    const clean = String(slot.url || '').trim();
    return /^https?:\\/\\//i.test(clean) ? clean : '';
  }
  if (slot.kind === 'upload' && slot.base64) {
    const safePo = poName.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40) || 'entry';
    const mime = String(slot.mimeType || 'image/jpeg');
    const ext = mime === 'image/png' ? '.png' : mime === 'image/webp' ? '.webp' : '.jpg';
    const fileName = safePo + '_' + slotLabel + '_' + Date.now() + ext;
    const bytes = Utilities.base64Decode(String(slot.base64));
    const blob = Utilities.newBlob(bytes, mime, fileName);
    const file = folder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return 'https://lh3.googleusercontent.com/d/' + file.getId() + '=w1600';
  }
  return '';
}

function formatSheetCell(url, storeAsFormula) {
  if (!url) return '';
  if (!storeAsFormula) return url;
  return '=IMAGE("' + url.replace(/"/g, '""') + '")';
}

function extractImageUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const m = s.match(/^=\\s*IMAGE\\s*\\(\\s*["']([^"']+)["']/i);
  return m && m[1] ? m[1].trim() : s;
}

function getOrCreateSpreadsheet() {
  try {
    const active = SpreadsheetApp.getActiveSpreadsheet();
    if (active && active.getName() === SHEET_NAME) return active;
  } catch (e) {}

  const files = DriveApp.getFilesByName(SHEET_NAME);
  while (files.hasNext()) {
    const f = files.next();
    if (f.getMimeType() === MimeType.GOOGLE_SHEETS && !f.isTrashed()) {
      return SpreadsheetApp.openById(f.getId());
    }
  }
  return SpreadsheetApp.create(SHEET_NAME);
}

function getOrCreateTab(ss) {
  let sheet = ss.getSheetByName(TAB_NAME) || ss.getSheets()[0];
  if (!sheet) sheet = ss.insertSheet(TAB_NAME);

  const headerVals = sheet.getRange(1, 1, 1, 4).getValues()[0];
  const needsHeader = HEADERS.some(function (h, i) {
    return String(headerVals[i] || '').trim().toLowerCase() !== h.toLowerCase();
  });

  if (needsHeader) {
    sheet.getRange(1, 1, 1, 4).setValues([HEADERS]);
    const hdr = sheet.getRange(1, 1, 1, 4);
    hdr.setBackground('#0f172a').setFontColor('#ffffff').setFontWeight('bold').setVerticalAlignment('middle');
    sheet.setFrozenRows(1);
    sheet.setRowHeight(1, 42);
    sheet.setColumnWidth(1, 250);
    sheet.setColumnWidth(2, 220);
    sheet.setColumnWidth(3, 220);
    sheet.setColumnWidth(4, 220);
  }
  return sheet;
}

function getOrCreateFolder(name) {
  const folders = DriveApp.getFoldersByName(name);
  while (folders.hasNext()) {
    const f = folders.next();
    if (!f.isTrashed()) return f;
  }
  return DriveApp.createFolder(name);
}

function generateSlidesFromSheet() {
  const ss = getOrCreateSpreadsheet();
  const sheet = getOrCreateTab(ss);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    throw new Error('No entries found in BuildingPictures sheet.');
  }

  const formulas = sheet.getRange(2, 1, lastRow - 1, 4).getFormulas();
  const values = sheet.getRange(2, 1, lastRow - 1, 4).getValues();
  const title = SHEET_NAME + ' — ' + new Date().toLocaleDateString();
  const pres = SlidesApp.create(title);
  const defaultSlide = pres.getSlides()[0];

  // Cover slide
  const cover = pres.appendSlide(SlidesApp.PredefinedLayout.BLANK);
  cover.getBackground().setSolidFill('#0f172a');
  const titleBox = cover.insertTextBox(title, 56, 150, 608, 70);
  titleBox.getText().getTextStyle().setFontSize(30).setBold(true).setForegroundColor('#ffffff');
  const subBox = cover.insertTextBox(
    'Generated from Google Sheet "' + SHEET_NAME + '" (' + (lastRow - 1) + ' entries)',
    56,
    228,
    580,
    36
  );
  subBox.getText().getTextStyle().setFontSize(13).setForegroundColor('#cbd5e1');

  let count = 1;
  for (let i = 0; i < values.length; i++) {
    const poName = String(values[i][0] || '').trim() || ('Row ' + (i + 2));
    const picUrls = [
      extractImageUrl(formulas[i][1] || values[i][1]),
      extractImageUrl(formulas[i][2] || values[i][2]),
      extractImageUrl(formulas[i][3] || values[i][3]),
    ];

    const slide = pres.appendSlide(SlidesApp.PredefinedLayout.BLANK);
    slide.getBackground().setSolidFill('#f8fafc');
    const hdrBox = slide.insertShape(SlidesApp.ShapeType.RECTANGLE, 0, 0, 720, 60);
    hdrBox.getFill().setSolidFill('#ffffff');
    hdrBox.getBorder().setTransparent();
    const rule = slide.insertShape(SlidesApp.ShapeType.RECTANGLE, 0, 60, 720, 2);
    rule.getFill().setSolidFill('#1d4ed8');
    rule.getBorder().setTransparent();

    const poBox = slide.insertTextBox(poName, 28, 15, 560, 32);
    poBox.getText().getTextStyle().setFontSize(18).setBold(true).setForegroundColor('#0f172a');

    const slotW = 210;
    const gap = 17;
    for (let s = 0; s < 3; s++) {
      const x = 28 + s * (slotW + gap);
      const card = slide.insertShape(SlidesApp.ShapeType.RECTANGLE, x, 86, slotW, 258);
      card.getFill().setSolidFill('#ffffff');
      card.getBorder().getLineFill().setSolidFill('#e2e8f0');

      if (picUrls[s] && /^https?:\\/\\//i.test(picUrls[s])) {
        try {
          slide.insertImage(picUrls[s], x + 10, 96, slotW - 20, 210);
        } catch (err) {
          const msg = slide.insertTextBox('Image unavailable', x + 12, 185, slotW - 24, 28);
          msg.getText().getTextStyle().setFontSize(10).setForegroundColor('#64748b');
        }
      }
      const cap = slide.insertTextBox('Pic ' + (s + 1), x + 10, 314, slotW - 20, 20);
      cap.getText().getTextStyle().setFontSize(10).setBold(true).setForegroundColor('#475569');
      cap.getText().getParagraphStyle().setParagraphAlignment(SlidesApp.ParagraphAlignment.CENTER);
    }
    count++;
  }

  defaultSlide.remove();
  return { url: pres.getUrl(), title: title, count: count };
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
`;

import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Strict allowlist for Google Apps Script Web App /exec endpoint to block SSRF.
const APPS_SCRIPT_URL_REGEX =
  /^https:\/\/script\.google\.com\/macros\/s\/[a-zA-Z0-9_-]+\/exec(?:\?.*)?$/;

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const MAX_BASE64_LENGTH = 4_000_000; // ~3 MB per compressed image
const MAX_PO_NAME_LENGTH = 160;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 30;

interface RateEntry {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateEntry>();

function isRateLimited(ipKey: string): boolean {
  const now = Date.now();
  // Opportunistic cleanup so the map stays small.
  if (rateBuckets.size > 500) {
    for (const [k, v] of rateBuckets.entries()) {
      if (v.resetAt <= now) rateBuckets.delete(k);
    }
  }
  const existing = rateBuckets.get(ipKey);
  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(ipKey, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return false;
  }
  if (existing.count >= RATE_LIMIT_MAX_REQUESTS) {
    return true;
  }
  existing.count += 1;
  return false;
}

interface UploadImagePayload {
  kind: 'upload';
  mimeType: string;
  base64: string;
  fileName: string;
}

interface UrlImagePayload {
  kind: 'url';
  url: string;
}

type NormalizedImageSlot = UploadImagePayload | UrlImagePayload | null;

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function validateImageSlot(
  raw: unknown,
  slotLabel: string
): { value: NormalizedImageSlot; error?: string } {
  if (raw === null || raw === undefined || raw === '') {
    return { value: null };
  }
  if (typeof raw !== 'object') {
    return { value: null, error: `${slotLabel} must be an object or empty.` };
  }

  const slot = raw as Record<string, unknown>;
  if (slot.kind === 'url') {
    const url = typeof slot.url === 'string' ? slot.url.trim() : '';
    if (!url) return { value: null };
    if (url.length > 2000 || !isValidHttpUrl(url)) {
      return {
        value: null,
        error: `${slotLabel} must be a valid http:// or https:// URL.`,
      };
    }
    return { value: { kind: 'url', url } };
  }

  if (slot.kind === 'upload') {
    const mimeType = typeof slot.mimeType === 'string' ? slot.mimeType.trim() : '';
    const base64 = typeof slot.base64 === 'string' ? slot.base64.trim() : '';
    const fileName =
      typeof slot.fileName === 'string' ? slot.fileName.trim().slice(0, 120) : `${slotLabel}.jpg`;

    if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
      return {
        value: null,
        error: `${slotLabel} must be a JPG, PNG, or WebP image.`,
      };
    }
    if (!base64 || base64.length > MAX_BASE64_LENGTH) {
      return {
        value: null,
        error: `${slotLabel} exceeds the maximum allowed image size.`,
      };
    }
    if (!/^[A-Za-z0-9+/=]+$/.test(base64)) {
      return {
        value: null,
        error: `${slotLabel} image payload is invalid.`,
      };
    }
    return {
      value: {
        kind: 'upload',
        mimeType,
        base64,
        fileName: fileName.replace(/[^a-zA-Z0-9._-]/g, '_') || `${slotLabel}.jpg`,
      },
    };
  }

  return { value: null, error: `${slotLabel} has an unsupported format.` };
}

function getConfiguredScriptUrl(): string | null {
  const raw = (process.env.APPS_SCRIPT_URL || '').trim();
  if (!raw) return null;
  if (!APPS_SCRIPT_URL_REGEX.test(raw)) return null;
  return raw;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '14mb' }));

  // Returns whether the public Post Office form endpoint is connected (never exposes the URL).
  app.get('/api/intake/status', (_req: Request, res: Response) => {
    const raw = (process.env.APPS_SCRIPT_URL || '').trim();
    const valid = Boolean(raw && APPS_SCRIPT_URL_REGEX.test(raw));
    res.json({
      configured: valid,
      invalidFormat: Boolean(raw && !valid),
    });
  });

  // Public Post Office submission proxy -> forwards directly to the owner's Google Apps Script Web App.
  app.post('/api/intake/submit', async (req: Request, res: Response) => {
    const scriptUrl = getConfiguredScriptUrl();
    if (!scriptUrl) {
      res.status(503).json({
        error:
          'Public submissions are not connected to Google Sheets yet. Complete the one-time Apps Script setup in Owner Admin.',
      });
      return;
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        error: 'Too many submissions from this connection. Please wait a few minutes and try again.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Invalid submission payload.' });
      return;
    }

    const poName = typeof body.poName === 'string' ? body.poName.trim() : '';
    if (!poName) {
      res.status(400).json({ error: 'Post Office Name is required.' });
      return;
    }
    if (poName.length > MAX_PO_NAME_LENGTH) {
      res.status(400).json({
        error: `Post Office Name must be ${MAX_PO_NAME_LENGTH} characters or fewer.`,
      });
      return;
    }

    const pic1Check = validateImageSlot(body.pic1, 'Pic1');
    if (pic1Check.error) {
      res.status(400).json({ error: pic1Check.error });
      return;
    }
    const pic2Check = validateImageSlot(body.pic2, 'Pic2');
    if (pic2Check.error) {
      res.status(400).json({ error: pic2Check.error });
      return;
    }
    const pic3Check = validateImageSlot(body.pic3, 'Pic3');
    if (pic3Check.error) {
      res.status(400).json({ error: pic3Check.error });
      return;
    }

    if (!pic1Check.value && !pic2Check.value && !pic3Check.value) {
      res.status(400).json({ error: 'Please attach at least one building photo.' });
      return;
    }

    const forwardPayload = {
      action: 'submitEntry',
      poName,
      pic1: pic1Check.value,
      pic2: pic2Check.value,
      pic3: pic3Check.value,
      storeAsFormula: true,
      secret: (process.env.APPS_SCRIPT_SHARED_SECRET || '').trim() || undefined,
    };

    try {
      const upstream = await fetch(scriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(forwardPayload),
        redirect: 'follow',
      });

      const responseText = await upstream.text();
      let parsed: Record<string, unknown> | null = null;
      try {
        parsed = JSON.parse(responseText) as Record<string, unknown>;
      } catch {
        // Apps Script returns HTML if deployment access is not set to "Anyone".
      }

      if (!upstream.ok || !parsed || parsed.ok !== true) {
        const message =
          (parsed && typeof parsed.error === 'string' && parsed.error) ||
          (responseText.includes('accounts.google.com')
            ? 'Apps Script web app requires "Who has access: Anyone" in deployment settings.'
            : 'Google Sheets rejected the submission. Please check your Apps Script deployment.');
        res.status(502).json({ error: message });
        return;
      }

      res.json({
        ok: true,
        poName,
        rowNumber: typeof parsed.rowNumber === 'number' ? parsed.rowNumber : undefined,
        uploadedCount:
          typeof parsed.uploadedCount === 'number' ? parsed.uploadedCount : undefined,
      });
    } catch (err) {
      console.error('Intake forwarding error:', err);
      res.status(502).json({
        error: 'Could not reach the Google Sheets intake service. Please try again shortly.',
      });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BuildingPictures server listening on http://localhost:${PORT}`);
  });
}

void startServer();

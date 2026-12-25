export interface CompressedImage {
  kind: 'upload';
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  base64: string;
  fileName: string;
  previewUrl: string;
  sizeBytes: number;
}

const MAX_DIMENSION = 1400;
const JPEG_QUALITY = 0.8;
const MAX_INPUT_BYTES = 15 * 1024 * 1024; // 15 MB raw camera file cap

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode selected image file.'));
    img.src = src;
  });
}

/**
 * Resizes and compresses a user-selected photo in the browser to a crisp JPEG
 * so mobile uploads to Google Drive finish quickly and stay under payload limits.
 */
export async function compressPhotoForUpload(
  file: File,
  slotLabel: 'Pic1' | 'Pic2' | 'Pic3'
): Promise<CompressedImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPG, PNG, or WebP).');
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error('Image is larger than 15 MB. Please choose a smaller photo.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);
    let { width, height } = img;

    if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
      const ratio = Math.min(MAX_DIMENSION / width, MAX_DIMENSION / height);
      width = Math.max(1, Math.round(width * ratio));
      height = Math.max(1, Math.round(height * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas is unavailable for image processing.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
    const commaIdx = dataUrl.indexOf(',');
    const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';
    const approxBytes = Math.floor((base64.length * 3) / 4);

    if (approxBytes > 2.8 * 1024 * 1024) {
      // One extra compression pass if a very dense photo is still large.
      const tighterUrl = canvas.toDataURL('image/jpeg', 0.62);
      const tighterBase64 = tighterUrl.slice(tighterUrl.indexOf(',') + 1);
      const tighterBytes = Math.floor((tighterBase64.length * 3) / 4);
      const baseName = file.name.replace(/\.[^.]+$/, '') || slotLabel;
      return {
        kind: 'upload',
        mimeType: 'image/jpeg',
        base64: tighterBase64,
        fileName: `${baseName}.jpg`,
        previewUrl: tighterUrl,
        sizeBytes: tighterBytes,
      };
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || slotLabel;
    return {
      kind: 'upload',
      mimeType: 'image/jpeg',
      base64,
      fileName: `${baseName}.jpg`,
      previewUrl: dataUrl,
      sizeBytes: approxBytes,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

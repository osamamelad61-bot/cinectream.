export const ADMIN_EMAIL = 'osamamelad61@gmail.com';

/**
 * Checks whether a user is the verified site administrator.
 */
export function isAdminUser(user: { email?: string | null; emailVerified?: boolean } | null | undefined): boolean {
  return Boolean(user && user.email === ADMIN_EMAIL && user.emailVerified === true);
}

/**
 * Validates that an external link uses an explicit safe http(s) protocol.
 * Blocks javascript:, data:, vbscript:, and malformed URLs.
 */
export function getSafeExternalUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Validates an image URL or safe raster data URI (png/jpeg/webp only, blocking SVG/script injection).
 */
export function getSafeImageUrl(url: string | null | undefined, fallback = ''): string {
  if (!url || typeof url !== 'string') return fallback;
  const trimmed = url.trim();
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  const safeHttp = getSafeExternalUrl(trimmed);
  return safeHttp ?? fallback;
}

/**
 * Safely serializes JSON-LD payloads by escaping characters that could break out of a <script> tag.
 */
export function serializeSafeJsonLd(payload: Record<string, unknown>): string {
  return JSON.stringify(payload)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Validates and compresses a user-uploaded raster image into a compact JPEG data URL
 * so it stays well within Firestore's document size limits and blocks SVG XSS uploads.
 */
export function compressAvatarImage(file: File): Promise<string> {
  const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
  if (!ALLOWED_TYPES.includes(file.type)) {
    return Promise.reject(new Error('INVALID_IMAGE_TYPE'));
  }
  if (file.size > 5 * 1024 * 1024) {
    return Promise.reject(new Error('IMAGE_TOO_LARGE'));
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('READ_FAILED'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('DECODE_FAILED'));
      img.onload = () => {
        const maxSize = 256;
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('CANVAS_UNAVAILABLE'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        if (dataUrl.length > 140000) {
          reject(new Error('COMPRESSED_TOO_LARGE'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

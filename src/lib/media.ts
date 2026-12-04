/* ==========================================================================
   Centralized Client-Side Image Compression & Supabase Storage Uploader
   Used by ProfilePhotoScreen, HomeScreen (Mi Perfil), and ConquiTab (SOPORTE).
   ========================================================================== */

import { supabase } from './supabase';
import type { FutureSelfSubtlety } from '../types/conquo';

export async function compressImageToWebP(
  file: File,
  options: { maxDimension?: number; squareCrop?: boolean; quality?: number } = {}
): Promise<{ blob: Blob; dataUrl: string }> {
  const maxDim = options.maxDimension ?? 256;
  const squareCrop = options.squareCrop ?? true;
  const quality = options.quality ?? 0.84;

  const img = await loadImageFromFile(file);
  const srcW = img.naturalWidth || img.width || maxDim;
  const srcH = img.naturalHeight || img.height || maxDim;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D no disponible');
  }

  if (squareCrop) {
    const side = Math.min(srcW, srcH);
    const sx = Math.floor((srcW - side) / 2);
    const sy = Math.floor((srcH - side) / 2);
    const outSide = Math.min(maxDim, side);
    canvas.width = outSide;
    canvas.height = outSide;
    ctx.drawImage(img, sx, sy, side, side, 0, 0, outSide, outSide);
  } else {
    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    canvas.width = Math.max(1, Math.round(srcW * scale));
    canvas.height = Math.max(1, Math.round(srcH * scale));
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  }

  const dataUrl = canvas.toDataURL('image/webp', quality);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      b => (b ? resolve(b) : reject(new Error('No se pudo comprimir imagen'))),
      'image/webp',
      quality
    );
  });

  return { blob, dataUrl };
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = err => {
      URL.revokeObjectURL(objectUrl);
      reject(err);
    };
    img.src = objectUrl;
  });
}

/**
 * Compresses an avatar to a crisp 256x256 WebP (~12 KB) and uploads it to the
 * owner-scoped folder inside `conquo-avatars`, falling back to the compressed
 * WebP Data URL if Storage is unreachable.
 */
export async function uploadCompressedAvatar(
  authId: string | undefined,
  file: File
): Promise<string> {
  const { blob, dataUrl } = await compressImageToWebP(file, {
    maxDimension: 256,
    squareCrop: true,
    quality: 0.84,
  });

  if (!authId) return dataUrl;

  const objectPath = `${authId}/avatar-${Date.now()}.webp`;
  const { error } = await supabase.storage
    .from('conquo-avatars')
    .upload(objectPath, blob, { contentType: 'image/webp', upsert: true });

  if (error) {
    console.warn('[Conquo Media] Fallback a WebP compacto local:', error.message);
    return dataUrl;
  }

  const { data } = supabase.storage.from('conquo-avatars').getPublicUrl(objectPath);
  return data?.publicUrl || dataUrl;
}

/**
 * Compresses a support screenshot (max 1080px WebP) and uploads it to the
 * private owner-scoped `conquo-support` bucket.
 */
export async function uploadSupportAttachment(
  authId: string | undefined,
  file: File
): Promise<{ attachmentName: string; attachmentUrl: string | null }> {
  if (!authId) {
    return { attachmentName: file.name, attachmentUrl: null };
  }

  try {
    const { blob } = await compressImageToWebP(file, {
      maxDimension: 1080,
      squareCrop: false,
      quality: 0.82,
    });
    const safeBase = file.name.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 48);
    const objectPath = `${authId}/${Date.now()}-${safeBase}.webp`;

    const { error } = await supabase.storage
      .from('conquo-support')
      .upload(objectPath, blob, { contentType: 'image/webp', upsert: false });

    if (error) {
      console.warn('[Conquo Media] No se pudo subir adjunto de soporte:', error.message);
      return { attachmentName: file.name, attachmentUrl: null };
    }

    return { attachmentName: file.name, attachmentUrl: objectPath };
  } catch {
    return { attachmentName: file.name, attachmentUrl: null };
  }
}

/* ==========================================================================
   Future Self (+10 Years) Private Portrait Helpers
   Reuses `compressImageToWebP` and stores assets inside owner-scoped
   private bucket `conquo-future-self` (with Signed URL resolution &
   resilient local WebP fallback when Storage bucket is not yet provisioned).
   ========================================================================== */

const FUTURE_SELF_BUCKET = 'conquo-future-self';

function loadImageFromUrl(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = err => reject(err);
    img.src = src;
  });
}

/**
 * Prepares a crisp 896x896 square WebP portrait (~65–95 KB) from either a File
 * or an existing avatar URL, returning `{ blob, dataUrl, base64, mimeType }`.
 */
export async function prepareFutureSelfSourceImage(
  input: File | string
): Promise<{ blob: Blob; dataUrl: string; base64: string; mimeType: string }> {
  if (input instanceof File) {
    const { blob, dataUrl } = await compressImageToWebP(input, {
      maxDimension: 896,
      squareCrop: true,
      quality: 0.86,
    });
    const base64 = dataUrl.replace(/^data:[^;]+;base64,/, '');
    return { blob, dataUrl, base64, mimeType: 'image/webp' };
  }

  const img = await loadImageFromUrl(input);
  const srcW = img.naturalWidth || img.width || 512;
  const srcH = img.naturalHeight || img.height || 512;
  const side = Math.min(srcW, srcH);
  const sx = Math.floor((srcW - side) / 2);
  const sy = Math.floor((srcH - side) / 2);
  const outSide = Math.min(896, side);

  const canvas = document.createElement('canvas');
  canvas.width = outSide;
  canvas.height = outSide;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D no disponible');
  ctx.drawImage(img, sx, sy, side, side, 0, 0, outSide, outSide);

  const dataUrl = canvas.toDataURL('image/webp', 0.86);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      b => (b ? resolve(b) : reject(new Error('No se pudo comprimir retrato'))),
      'image/webp',
      0.86
    );
  });
  const base64 = dataUrl.replace(/^data:[^;]+;base64,/, '');
  return { blob, dataUrl, base64, mimeType: 'image/webp' };
}

/**
 * Converts a generated AI portrait Data URL into a compact WebP Blob + Data URL.
 */
export async function normalizeDataUrlToWebP(
  rawDataUrl: string,
  maxDimension = 896
): Promise<{ blob: Blob; dataUrl: string }> {
  const img = await loadImageFromUrl(rawDataUrl);
  const srcW = img.naturalWidth || img.width || maxDimension;
  const srcH = img.naturalHeight || img.height || maxDimension;
  const side = Math.min(srcW, srcH);
  const sx = Math.floor((srcW - side) / 2);
  const sy = Math.floor((srcH - side) / 2);
  const outSide = Math.min(maxDimension, side);

  const canvas = document.createElement('canvas');
  canvas.width = outSide;
  canvas.height = outSide;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D no disponible');
  ctx.drawImage(img, sx, sy, side, side, 0, 0, outSide, outSide);

  const dataUrl = canvas.toDataURL('image/webp', 0.86);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      b => (b ? resolve(b) : reject(new Error('No se pudo normalizar retrato'))),
      'image/webp',
      0.86
    );
  });
  return { blob, dataUrl };
}

/**
 * Uploads a Future Self portrait (`source` or `aged`) to the private owner-scoped
 * `conquo-future-self` bucket and returns `{ storagePath, signedUrl }`.
 */
export async function uploadFutureSelfPortrait(
  authId: string | undefined,
  blob: Blob,
  fallbackDataUrl: string,
  variant: 'source' | 'aged'
): Promise<{ storagePath: string | null; displayUrl: string }> {
  if (!authId) {
    return { storagePath: null, displayUrl: fallbackDataUrl };
  }

  const objectPath = `${authId}/${variant}-${Date.now()}.webp`;
  const { error } = await supabase.storage
    .from(FUTURE_SELF_BUCKET)
    .upload(objectPath, blob, { contentType: 'image/webp', upsert: true });

  if (error) {
    console.warn('[Conquo Media] Bucket privado no disponible, usando WebP local seguro:', error.message);
    return { storagePath: null, displayUrl: fallbackDataUrl };
  }

  const { data: signed } = await supabase.storage
    .from(FUTURE_SELF_BUCKET)
    .createSignedUrl(objectPath, 60 * 60 * 6);

  return {
    storagePath: objectPath,
    displayUrl: signed?.signedUrl || fallbackDataUrl,
  };
}

/**
 * Resolves a stored private path in `conquo-future-self` into a temporary Signed URL.
 */
export async function resolveFutureSelfPortraitUrl(
  storagePath?: string | null,
  fallbackDataUrl?: string | null
): Promise<string | null> {
  if (storagePath && !storagePath.startsWith('data:') && !storagePath.startsWith('http')) {
    const { data, error } = await supabase.storage
      .from(FUTURE_SELF_BUCKET)
      .createSignedUrl(storagePath, 60 * 60 * 6);
    if (!error && data?.signedUrl) {
      return data.signedUrl;
    }
  }
  if (storagePath && (storagePath.startsWith('data:') || storagePath.startsWith('http'))) {
    return storagePath;
  }
  return fallbackDataUrl || null;
}

/**
 * Permanently deletes all Future Self biometric files from `conquo-future-self`.
 */
export async function deleteFutureSelfPortraitsFromStorage(
  authId: string | undefined,
  paths: (string | null | undefined)[]
): Promise<void> {
  const validPaths = Array.from(
    new Set(
      paths.filter(
        (p): p is string =>
          Boolean(p) && !p!.startsWith('data:') && !p!.startsWith('http')
      )
    )
  );

  if (authId) {
    const { data: listed } = await supabase.storage.from(FUTURE_SELF_BUCKET).list(authId);
    if (Array.isArray(listed)) {
      for (const item of listed) {
        if (item.name) validPaths.push(`${authId}/${item.name}`);
      }
    }
  }

  const unique = Array.from(new Set(validPaths));
  if (unique.length > 0) {
    await supabase.storage.from(FUTURE_SELF_BUCKET).remove(unique).catch(() => null);
  }
}

/**
 * Editorial warm portrait fallback if Gemini multimodal image generation is offline
 * or rate-limited: preserves 100% of the user's face while applying subtle silver
 * desaturation on upper hair zones, matured micro-contrast, and golden-hour warmth.
 */
export async function createEditorialAgedPortraitFallback(
  sourceDataUrl: string,
  subtlety: FutureSelfSubtlety = 'natural'
): Promise<{ blob: Blob; dataUrl: string }> {
  const img = await loadImageFromUrl(sourceDataUrl);
  const side = Math.min(896, img.naturalWidth || img.width || 640);
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D no disponible');

  const intensity = subtlety === 'sutil' ? 0.65 : subtlety === 'sabio' ? 1.3 : 1.0;

  ctx.filter = `contrast(${(1 + 0.08 * intensity).toFixed(2)}) saturate(${(1 - 0.14 * intensity).toFixed(2)}) sepia(${(0.11 * intensity).toFixed(2)})`;
  ctx.drawImage(img, 0, 0, side, side);
  ctx.filter = 'none';

  const imgData = ctx.getImageData(0, 0, side, side);
  const d = imgData.data;
  for (let y = 0; y < side; y++) {
    const ny = y / side;
    const hairCrownMask = ny < 0.36 ? (0.36 - ny) / 0.36 : 0;
    for (let x = 0; x < side; x++) {
      const idx = (y * side + x) * 4;
      const r = d[idx];
      const g = d[idx + 1];
      const b = d[idx + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;

      // Subtle silver threads in dark crown/temple zones
      if (hairCrownMask > 0 && lum < 95) {
        const silverLift = hairCrownMask * 22 * intensity;
        d[idx] = Math.min(255, r + silverLift);
        d[idx + 1] = Math.min(255, g + silverLift);
        d[idx + 2] = Math.min(255, b + silverLift * 1.08);
      }

      // Fine organic film grain for lived-in editorial texture
      const grain = (((x * 73856093) ^ (y * 19349663)) & 15) - 7.5;
      const gAmt = grain * 0.55 * intensity;
      d[idx] = Math.max(0, Math.min(255, d[idx] + gAmt + 3 * intensity));
      d[idx + 1] = Math.max(0, Math.min(255, d[idx + 1] + gAmt + 1.5 * intensity));
      d[idx + 2] = Math.max(0, Math.min(255, d[idx + 2] + gAmt - 2 * intensity));
    }
  }
  ctx.putImageData(imgData, 0, 0);

  // Soft warm vignette framing
  const grad = ctx.createRadialGradient(
    side * 0.5,
    side * 0.46,
    side * 0.28,
    side * 0.5,
    side * 0.5,
    side * 0.72
  );
  grad.addColorStop(0, 'rgba(255, 244, 228, 0.04)');
  grad.addColorStop(1, 'rgba(26, 22, 18, 0.22)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, side, side);

  const dataUrl = canvas.toDataURL('image/webp', 0.86);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      b => (b ? resolve(b) : reject(new Error('No se pudo renderizar retrato'))),
      'image/webp',
      0.86
    );
  });
  return { blob, dataUrl };
}

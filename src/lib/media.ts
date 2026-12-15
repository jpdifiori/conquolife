/* ==========================================================================
   Centralized Client-Side Image Compression & Supabase Storage Uploader
   Used by ProfilePhotoScreen, HomeScreen (Mi Perfil), and ConquiTab (SOPORTE).
   ========================================================================== */

import { supabase } from './supabase';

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

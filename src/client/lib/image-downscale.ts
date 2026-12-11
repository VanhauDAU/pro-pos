/**
 * Shrinks a product photo before upload. Phone photos are often 3–5 MB at 4000 px, yet the
 * POS shows them at about 48–120 px and the guest menu at phone width; every cashier device
 * would otherwise download and decode the original.
 */
const MAX_SIDE_PX = 960;
const QUALITY = 0.85;
/** Already small enough: keep the original bytes. */
const KEEP_ORIGINAL_BELOW_BYTES = 250 * 1024;

export function downscaledSize(width: number, height: number, maxSide = MAX_SIDE_PX) {
  const longest = Math.max(width, height);
  if (longest <= maxSide) return { width, height };
  const scale = maxSide / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, QUALITY));
}

/** Returns a smaller WebP (or JPEG) copy, or the original file if that is not smaller. */
export async function downscaleImageForUpload(file: File): Promise<File> {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return file;
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file);
    const target = downscaledSize(bitmap.width, bitmap.height);
    const resized = target.width !== bitmap.width || target.height !== bitmap.height;
    if (!resized && file.size <= KEEP_ORIGINAL_BELOW_BYTES) return file;

    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;
    const context = canvas.getContext('2d');
    if (!context) return file;
    // Browsers without WebP encoding fall back to JPEG, which has no transparency.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, target.width, target.height);
    context.drawImage(bitmap, 0, 0, target.width, target.height);

    let blob = await canvasToBlob(canvas, 'image/webp');
    if (!blob || blob.type !== 'image/webp') blob = await canvasToBlob(canvas, 'image/jpeg');
    if (!blob || blob.size >= file.size) return file;

    const extension = blob.type === 'image/webp' ? 'webp' : 'jpg';
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
    return new File([blob], `${baseName}.${extension}`, { type: blob.type });
  } catch {
    return file;
  } finally {
    bitmap?.close();
  }
}

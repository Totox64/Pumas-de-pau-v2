import {
  EXPENSE_PHOTO_MAX_SIDE,
  expenseTicketFormatOf,
} from '@pumas/shared-contracts';

const JPEG_QUALITY = 0.85;

/**
 * Reduces a ticket photo before upload: JPEG whose longer side is at most
 * `maxSide` px, named `.jpg`. Returns the original file when the image cannot
 * be decoded (or drawn), or when it is already a JPEG no larger than that.
 */
export async function reduceImage(
  file: File,
  maxSide: number = EXPENSE_PHOTO_MAX_SIDE,
): Promise<File> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file;
  }
  try {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && expenseTicketFormatOf(file.name) === 'jpg') return file;
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return file;
    // JPEG has no transparency: transparent pixels become white, not black.
    context.fillStyle = 'white';
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY),
    );
    if (!blob) return file;
    return new File([blob], jpegName(file.name), { type: 'image/jpeg' });
  } catch {
    return file;
  } finally {
    bitmap.close();
  }
}

function jpegName(name: string): string {
  const dot = name.lastIndexOf('.');
  return `${dot > 0 ? name.slice(0, dot) : name}.jpg`;
}

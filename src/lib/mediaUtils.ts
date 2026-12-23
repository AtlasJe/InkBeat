import { translateText } from './i18n';

export async function resizeCoverImageToDataUrl(
  file: File,
  targetSize = 420
): Promise<string> {
  const lower = file.name.toLowerCase();
  const isImageMime = file.type.startsWith('image/');
  const isImageExt =
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp') ||
    lower.endsWith('.gif');

  if (!isImageMime && !isImageExt) {
    throw new Error(
      translateText(
        'Select a valid image (PNG, JPG, or WebP).',
        'Selecciona una imagen válida (PNG, JPG o WebP).'
      )
    );
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () =>
        reject(
          new Error(
            translateText(
              'Could not load the selected image.',
              'No se pudo cargar la imagen seleccionada.'
            )
          )
        );
      image.src = objectUrl;
    });

    const minDim = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
    const outSize = Math.max(64, Math.min(targetSize, minDim));
    const sx = Math.floor(((img.naturalWidth || img.width) - minDim) / 2);
    const sy = Math.floor(((img.naturalHeight || img.height) - minDim) / 2);

    const canvas = document.createElement('canvas');
    canvas.width = outSize;
    canvas.height = outSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error(
        translateText(
          'Could not process cover image in browser.',
          'No se pudo procesar la portada en el navegador.'
        )
      );
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, outSize, outSize);
    ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, outSize, outSize);

    const webp = canvas.toDataURL('image/webp', 0.86);
    if (webp.startsWith('data:image/webp')) {
      return webp;
    }
    return canvas.toDataURL('image/jpeg', 0.86);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function isSupportedVideoFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  const validExt =
    lower.endsWith('.mp4') ||
    lower.endsWith('.webm') ||
    lower.endsWith('.mov') ||
    lower.endsWith('.m4v') ||
    lower.endsWith('.ogv');
  const validMime = file.type.startsWith('video/');
  return validExt || validMime;
}

export function inferVideoMimeType(file: File): string {
  if (file.type && file.type.startsWith('video/')) {
    return file.type;
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.ogv')) return 'video/ogg';
  return 'video/mp4';
}

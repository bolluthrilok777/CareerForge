/**
 * Compresses an image File in the browser using <canvas> (max width 1024px, JPEG quality 0.7).
 * Includes a strict 3-second timeout fallback to the raw file so compression never hangs.
 */
export async function compressScreenshotFile(
  file: File,
  maxWidth = 1024,
  quality = 0.7
): Promise<File> {
  if (typeof window === 'undefined' || !file.type.startsWith('image/')) {
    return file;
  }

  return new Promise((resolve) => {
    let settled = false;
    const objectUrl = URL.createObjectURL(file);

    const finish = (result: File) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      URL.revokeObjectURL(objectUrl);
      resolve(result);
    };

    const timeoutId = setTimeout(() => {
      console.warn('⚠️ Image compression timed out after 3s, using raw file');
      finish(file);
    }, 3000);

    const img = new Image();

    img.onload = () => {
      try {
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;

        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');

        if (!ctx) {
          finish(file);
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              finish(file);
              return;
            }
            const baseName = file.name.replace(/\.[^.]+$/, '') || 'screenshot';
            const compressed = new File([blob], `${baseName}.jpg`, {
              type: 'image/jpeg',
              lastModified: Date.now(),
            });
            finish(compressed);
          },
          'image/jpeg',
          quality
        );
      } catch {
        finish(file);
      }
    };

    img.onerror = () => finish(file);
    img.src = objectUrl;
  });
}

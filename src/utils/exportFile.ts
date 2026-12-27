import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

/** Lowercase, filesystem-safe file name part (league names are free text). */
export function toFileSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'league'
  );
}

/**
 * Save a text file. Browsers download it. The Android WebView ignores blob downloads,
 * so the native app writes the file to its cache and opens the system share sheet.
 */
export async function exportTextFile(
  filename: string,
  text: string,
  mimeType = 'application/json'
): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const { uri } = await Filesystem.writeFile({
      path: filename,
      data: text,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    try {
      await Share.share({ title: filename, files: [uri] });
    } catch (err) {
      // Closing the share sheet rejects too, and is not a failure
      if (!/cancell?ed/i.test(err instanceof Error ? err.message : String(err))) throw err;
    }
    return;
  }

  const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Share or download a binary PNG image.
 * Native Capacitor writes raw base64 (omitting `encoding`) to Directory.Cache and opens the share sheet.
 */
export async function exportPngFile(
  filename: string,
  png: { blob: Blob; base64: string },
  shareMeta?: { title?: string; text?: string }
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const title = shareMeta?.title ?? filename;
  const text = shareMeta?.text;

  if (Capacitor.isNativePlatform()) {
    const { uri } = await Filesystem.writeFile({
      path: filename,
      data: png.base64,
      directory: Directory.Cache,
    });
    try {
      await Share.share({ title, text, files: [uri] });
      return 'shared';
    } catch (err) {
      if (/cancell?ed/i.test(err instanceof Error ? err.message : String(err))) {
        return 'cancelled';
      }
      throw err;
    }
  }

  if (
    typeof navigator !== 'undefined' &&
    typeof File !== 'undefined' &&
    typeof navigator.canShare === 'function'
  ) {
    const file = new File([png.blob], filename, { type: 'image/png' });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ title, text, files: [file] });
        return 'shared';
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return 'cancelled';
        throw err;
      }
    }
  }

  const url = URL.createObjectURL(png.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}

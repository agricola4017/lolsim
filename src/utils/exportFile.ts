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
export async function exportTextFile(filename: string, text: string): Promise<void> {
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

  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

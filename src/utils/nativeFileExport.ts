import { Capacitor } from '@capacitor/core';

async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to encode backup file.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Exports a Blob reliably on BOTH Web (standard anchor download) and standalone Android APK
 * (writes to Cache directory via @capacitor/filesystem and opens share/save sheet via @capacitor/share).
 */
export async function exportBackupFile(
  blob: Blob,
  fileName: string,
  shareTitle?: string
): Promise<{ mode: 'native-share' | 'web-download'; fileName: string }> {
  if (Capacitor.isNativePlatform()) {
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([
      import('@capacitor/filesystem'),
      import('@capacitor/share'),
    ]);

    const base64Data = await blobToBase64(blob);
    const written = await Filesystem.writeFile({
      path: fileName,
      data: base64Data,
      directory: Directory.Cache,
    });

    await Share.share({
      title: shareTitle || fileName,
      text: `Hisab Kitab backup: ${fileName}`,
      url: written.uri,
      dialogTitle: shareTitle || 'Save or Share Backup',
    });

    return { mode: 'native-share', fileName };
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return { mode: 'web-download', fileName };
}

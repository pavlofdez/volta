// Descarga de la APK y paso al instalador de Android. Android comprueba que está firmada con la misma
// clave que la app instalada: una APK de otra persona no la puede sustituir.
import { Directory, File, Paths } from 'expo-file-system';
import { startActivityAsync } from 'expo-intent-launcher';

import type { Release } from '@/features/updates/releases';

const GRANT_READ_URI_PERMISSION = 1;

const folder = () => new Directory(Paths.cache, 'updates');

/** Borra lo descargado antes: ocupa mucho y, si ya está instalado, no hace falta. */
export function clearDownloads() {
  const directory = folder();
  if (directory.exists) directory.delete();
}

/** `onProgress` recibe de 0 a 1. */
export async function downloadRelease(
  { url, size, version }: Release,
  onProgress: (progress: number) => void,
): Promise<File> {
  clearDownloads();
  const directory = folder();
  directory.create({ intermediates: true });
  const task = File.createDownloadTask(url, new File(directory, `volta-${version}.apk`), {
    onProgress: ({ bytesWritten }) => onProgress(Math.min(bytesWritten / size, 1)),
  });
  const file = await task.downloadAsync();
  if (!file || file.size !== size) throw new Error('La descarga no está completa');
  return file;
}

/** Android pide confirmación y, la primera vez, permiso para instalar apps desde Volta. */
export async function openInstaller(file: File): Promise<void> {
  await startActivityAsync('android.intent.action.VIEW', {
    data: file.contentUri,
    type: 'application/vnd.android.package-archive',
    flags: GRANT_READ_URI_PERMISSION,
  });
}

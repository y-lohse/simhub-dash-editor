import type { PackageFile } from '../model/dashboard';
// Inline, as a page left open while a new version is published could no longer load it.
import ZipWorker from './zip-worker?worker&inline';

export interface ZipRequest {
  readonly folderName: string;
  readonly files: readonly PackageFile[];
}

/** The bytes of a `.simhubdash`, made without holding up the page. */
export async function zipInWorker(
  folderName: string,
  files: readonly PackageFile[],
): Promise<Uint8Array> {
  const worker = new ZipWorker();
  try {
    return await new Promise<Uint8Array>((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<Uint8Array>) => {
        resolve(data);
      };
      worker.onerror = ({ message }) => {
        reject(new Error(`the package could not be made (${message})`));
      };
      const request: ZipRequest = { folderName, files };
      worker.postMessage(request);
    });
  } finally {
    worker.terminate();
  }
}

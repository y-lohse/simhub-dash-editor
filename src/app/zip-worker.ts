import { zipDashboardFolder } from '../model/export-package';
import type { ZipRequest } from './zip-in-worker';

self.onmessage = ({ data }: MessageEvent<ZipRequest>) => {
  const bytes = zipDashboardFolder(data.folderName, data.files);
  self.postMessage(bytes, { transfer: [bytes.buffer] });
};

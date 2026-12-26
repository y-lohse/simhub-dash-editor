import { useCallback, useRef, useState, type RefObject } from 'react';
import type { LiveMoment } from '../live/still-frame';
import type { DashboardPackage } from '../model/dashboard';
import { withPreviewPictures } from '../model/preview-pictures';
import { downloadSimhubdash } from './download-simhubdash';
import { drawPictures } from './draw-pictures';
import { picturesAreCurrent, type OpenDocument } from './open-document';

/** The next frame of the open dashboard; null when it is closed before. */
export type TakeMoment = () => Promise<LiveMoment | null>;

export interface Exporting {
  /** For the view of the open dashboard to fill. */
  readonly takeMoment: RefObject<TakeMoment | null>;
  /**
   * Downloads the dashboard, calling `onMade` just before; false when another export is still under
   * way.
   */
  readonly run: (document: OpenDocument, onMade: () => void) => Promise<boolean>;
  /** What the last export says about its pictures. */
  readonly notice: string | null;
  readonly dismiss: () => void;
}

export function useExport(): Exporting {
  const takeMoment = useRef<TakeMoment | null>(null);
  const busy = useRef(false);
  const [notice, setNotice] = useState<string | null>(null);
  const run = useCallback(async (document: OpenDocument, onMade: () => void) => {
    if (busy.current) return false;
    busy.current = true;
    setNotice(null);
    try {
      const { dashboardPackage: present } = document.history.present;
      if (picturesAreCurrent(document)) {
        await downloadSimhubdash(present, onMade);
      } else {
        const pictured = await withNewPictures(present, takeMoment.current);
        await downloadSimhubdash(pictured.dashboardPackage, onMade);
        setNotice(pictured.notice);
      }
    } finally {
      busy.current = false;
    }
    return true;
  }, []);
  const dismiss = useCallback(() => {
    setNotice(null);
  }, []);
  return { takeMoment, run, notice, dismiss };
}

async function withNewPictures(
  dashboardPackage: DashboardPackage,
  takeMoment: TakeMoment | null,
): Promise<{ dashboardPackage: DashboardPackage; notice: string | null }> {
  try {
    const moment = (await takeMoment?.()) ?? null;
    if (moment !== null) {
      const { files, leftOut } = await drawPictures(dashboardPackage, moment);
      return {
        dashboardPackage: withPreviewPictures(dashboardPackage, files),
        notice: leftOut.length === 0 ? null : leftOutNotice(leftOut),
      };
    }
  } catch {
    // Whatever went wrong with the pictures, the dashboard itself is exported.
  }
  return {
    dashboardPackage: withPreviewPictures(dashboardPackage, []),
    notice: 'The preview pictures could not be made. The dashboard was exported without them.',
  };
}

function leftOutNotice(screens: readonly string[]): string {
  const [only] = screens;
  return screens.length === 1 && only !== undefined
    ? `The preview picture of “${only}” could not be made. The dashboard was exported without it.`
    : `The preview pictures of ${String(screens.length)} screens could not be made. The dashboard was exported without them.`;
}

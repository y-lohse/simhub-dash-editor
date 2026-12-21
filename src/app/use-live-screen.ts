import { useEffect, useRef, useState } from 'react';
import { computeScreen } from '../live/compute-screen';
import type { DashboardFile, DashboardPackage, Screen } from '../model/dashboard';
import {
  createFrameThrottle,
  liveSession,
  nextShownFrame,
  type LiveSession,
  type ShownFrame,
} from './live-loop';
import { NO_TEST_VALUES } from './test-values';

/**
 * Computes `screen` (one of `file`'s screens) at 60 Hz while the page is visible. Re-renders only
 * when the shown frame changes; null until the first frame of this screen.
 */
export function useLiveScreen(
  dashboardPackage: DashboardPackage,
  file: DashboardFile | undefined,
  screen: Screen | undefined,
): ShownFrame | null {
  const session = useRef<LiveSession | null>(null);
  const [shown, setShown] = useState<{ source: Screen; frame: ShownFrame } | null>(null);

  useEffect(() => {
    if (file === undefined || screen === undefined) return;
    session.current = liveSession(session.current, dashboardPackage);
    const { state } = session.current;
    const due = createFrameThrottle();
    let last: ShownFrame | null = null;
    let handle: number | null = null;

    const tick = (nowMs: number) => {
      handle = requestAnimationFrame(tick);
      if (!due(nowMs)) return;
      const computed = computeScreen(
        file,
        screen,
        dashboardPackage.widgets,
        NO_TEST_VALUES,
        { nowMs, random: Math.random },
        state,
      );
      const next = nextShownFrame(last, computed);
      if (next === last) return;
      last = next;
      setShown({ source: screen, frame: next });
    };
    const start = () => {
      if (handle === null && document.visibilityState === 'visible') {
        handle = requestAnimationFrame(tick);
      }
    };
    const stop = () => {
      if (handle !== null) cancelAnimationFrame(handle);
      handle = null;
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') start();
      else stop();
    };

    start();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [dashboardPackage, file, screen]);

  return shown !== null && shown.source === screen ? shown.frame : null;
}

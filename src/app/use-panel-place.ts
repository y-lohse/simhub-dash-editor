import { useLayoutEffect, useState } from 'react';
import { EXPANDED_WIDTH } from './SidePanel';

export interface PanelPlace {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Where a panel at the right edge is on the page, followed while `following`. A collapsed one gives
 * the place it takes when expanded. Null until it was first measured.
 */
export function usePanelPlace(panel: HTMLElement | null, following: boolean): PanelPlace | null {
  const [place, setPlace] = useState<PanelPlace | null>(null);

  useLayoutEffect(() => {
    if (panel === null || !following) return;
    const measure = () => {
      const { right, top, width, height } = panel.getBoundingClientRect();
      const shown = Number(panel.getAttribute(EXPANDED_WIDTH) ?? width);
      setPlace({ left: right - shown, top, width: shown, height });
    };
    // The observer reports at once and on each change of size; a move alone comes with the window's.
    const observer = new ResizeObserver(measure);
    observer.observe(panel);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [panel, following]);

  return place;
}

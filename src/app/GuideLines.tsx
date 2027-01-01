import { memo, useEffect, useRef } from 'react';
import { dashboardToPointer, type Placement, type Point } from './dashboard-point';
import type { Guide } from './guides';
import classes from './Guides.module.css';
import { crispLine } from './ruler-marks';
import type { Area } from './use-canvas-view';
import { pointIn, type GuideDrag } from './use-guide-drag';
import { GUIDE_ATTRIBUTE, type GuideControl } from './use-guides';

/** How far from a guide a press still grabs it, in CSS pixels. */
const GRAB = 3;

/** The guides across the whole canvas area. A press next to one goes to what lies under it. */
export function GuideLines({
  control: { locked, guides, lines, typed, type, focused },
  drag: { dragged, removing, handlers },
  placement,
  area,
  panning,
  covers,
}: {
  control: GuideControl;
  drag: GuideDrag;
  placement: Placement;
  area: Area;
  panning: boolean;
  /** Whether an item lies under the point, in CSS pixels of the area. */
  covers: (at: Point) => boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focused === null) return;
    const guide = root.current?.querySelector(`[${GUIDE_ATTRIBUTE}="${String(focused.id)}"]`);
    if (guide instanceof HTMLElement) guide.focus({ preventScroll: true });
  }, [focused]);

  const changing = dragged?.guide ?? typed?.guide;
  const isNew = changing !== undefined && !guides.some(({ id }) => id === changing.id);
  const shown = [
    ...lines.map((guide) => (guide.id === changing?.id ? changing : guide)),
    ...(isNew ? [changing] : []),
  ];
  return (
    <div
      ref={root}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
      {...handlers}
      onDoubleClick={(event) => {
        const at = pointIn(event);
        // As a click, it is the item's.
        if (covers(at)) return;
        event.stopPropagation();
        const { target } = event;
        const id = target instanceof Element ? target.getAttribute(GUIDE_ATTRIBUTE) : null;
        const guide = guides.find((candidate) => String(candidate.id) === id);
        if (guide !== undefined) type({ guide, along: guide.axis === 'x' ? at.y : at.x });
      }}
    >
      {shown.map((guide) => (
        <GuideLine
          key={guide.id}
          guide={guide}
          placement={placement}
          area={area}
          locked={locked}
          panning={panning}
          hidden={removing && guide === changing}
        />
      ))}
    </div>
  );
}

/** Memoised: a grid makes hundreds, and the canvas renders with every live frame. */
const GuideLine = memo(function GuideLine({
  guide: { id, axis, at },
  placement,
  area,
  locked,
  panning,
  hidden,
}: {
  guide: Guide;
  locked: boolean;
  placement: Placement;
  area: Area;
  panning: boolean;
  /** Not taken away: it holds the pointer of the drag. */
  hidden: boolean;
}) {
  const vertical = axis === 'x';
  const position = dashboardToPointer({ x: at, y: at }, placement)[axis];
  const { start, width } = crispLine(position, area.devicePixelRatio);
  const length = vertical ? area.height : area.width;
  // Out of view it cannot be grabbed, nor reached with Tab.
  const inView = position >= 0 && position <= (vertical ? area.width : area.height);
  return (
    <div
      role={locked ? 'img' : 'button'}
      tabIndex={locked ? undefined : inView ? 0 : -1}
      className={classes['guide']}
      aria-label={`${vertical ? 'Vertical' : 'Horizontal'} guide at ${String(at)}${locked ? ', locked' : ''}`}
      {...{ [GUIDE_ATTRIBUTE]: id }}
      style={{
        ...(vertical
          ? { left: start - GRAB, top: 0, width: width + 2 * GRAB, height: length }
          : { left: 0, top: start - GRAB, width: length, height: width + 2 * GRAB }),
        cursor: vertical ? 'ew-resize' : 'ns-resize',
        opacity: hidden ? 0 : 1,
        ...(locked || panning ? { pointerEvents: 'none' } : {}),
      }}
    >
      <div
        className={classes['line']}
        data-testid="guide-line"
        style={
          vertical
            ? { left: GRAB, top: 0, width, height: length }
            : { left: 0, top: GRAB, width: length, height: width }
        }
      />
    </div>
  );
});

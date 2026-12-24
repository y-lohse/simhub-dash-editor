import { dashboardToPointer, type Placement } from './dashboard-point';
import type { SnapLine } from './snap';

/** The lines a drag is snapped to, one screen pixel thin at every zoom. */
export function SnapLines({
  lines,
  placement,
}: {
  lines: readonly SnapLine[];
  placement: Placement;
}) {
  return lines.map(({ axis, at, from, to }) => {
    const point = (along: number) =>
      dashboardToPointer(axis === 'x' ? { x: at, y: along } : { x: along, y: at }, placement);
    const [start, end] = [point(from), point(to)];
    return (
      <line
        key={`${axis}${String(at)}`}
        data-testid="snap-line"
        data-axis={axis}
        data-at={at}
        data-from={from}
        data-to={to}
        x1={start.x}
        y1={start.y}
        x2={end.x}
        y2={end.y}
        stroke="var(--mantine-color-pink-5)"
        strokeWidth={1}
      />
    );
  });
}

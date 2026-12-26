import { Paper, Text } from '@mantine/core';
import { memo } from 'react';
import type { Box, Size } from '../renderer/geometry';
import { dashboardToPointer, type Placement, type Point } from './dashboard-point';
import type { Guide } from './guides';
import classes from './Guides.module.css';
import { RenameField } from './RenameField';
import { crispLine, RULER_SIZE, rulerMarks } from './ruler-marks';
import type { Axis } from './snap';
import type { Area } from './use-canvas-view';
import type { GuideDrag } from './use-guide-drag';
import { RULER_ATTRIBUTE, type GuideControl } from './use-guides';

const BORDER = '1px solid var(--mantine-color-default-border)';
/** The room for the position of a guide, and its distance from the pointer or the guide. */
const LABEL: Size = { width: 80, height: 24 };
const FIELD: Size = { width: 110, height: 52 };
const GAP = 10;

/**
 * The rulers along the top and the left edge, which give new guides, and what is typed or shown
 * about the position of one.
 */
export function Rulers({
  control: { typed, type, put, focus },
  drag: { dragged, removing, handlers },
  placement,
  area,
  selected,
}: {
  control: GuideControl;
  drag: GuideDrag;
  placement: Placement;
  area: Area;
  /** The box around the selected items, in dashboard pixels; null without any. */
  selected: Box | null;
}) {
  const { scale, left, top } = placement;
  const shared = { scale, devicePixelRatio: area.devicePixelRatio };
  return (
    <div
      data-testid="rulers"
      // Over the tool that draws an item too.
      style={{ position: 'absolute', inset: 0, zIndex: 1, pointerEvents: 'none' }}
      {...handlers}
      onDoubleClick={(event) => {
        event.stopPropagation();
      }}
    >
      <Ruler gives="y">
        <Marks
          {...shared}
          measures="x"
          origin={left}
          length={area.width}
          from={selected?.left ?? null}
          size={selected?.width ?? 0}
        />
      </Ruler>
      <Ruler gives="x">
        <Marks
          {...shared}
          measures="y"
          origin={top}
          length={area.height}
          from={selected?.top ?? null}
          size={selected?.height ?? 0}
        />
      </Ruler>
      <div
        className={classes['ruler']}
        style={{ width: RULER_SIZE, height: RULER_SIZE, borderRight: BORDER, borderBottom: BORDER }}
        onPointerDown={(event) => {
          event.stopPropagation();
        }}
      />
      {dragged !== null && (
        <Paper
          data-testid="guide-position"
          withBorder
          px={6}
          style={{ position: 'absolute', ...beside(dragged.pointer, LABEL, area) }}
        >
          <Text size="xs">{removing ? 'Remove' : positionText(dragged.guide)}</Text>
        </Paper>
      )}
      {typed !== null && (
        <div
          key={typed.guide.id}
          style={{
            position: 'absolute',
            width: FIELD.width,
            pointerEvents: 'auto',
            ...beside(onGuide(typed.guide, typed.along, placement), FIELD, area),
          }}
          onPointerDown={(event) => {
            event.stopPropagation();
          }}
        >
          <RenameField
            name={String(Math.round(typed.guide.at))}
            label={`${NAMES[typed.guide.axis]} of the guide`}
            emptyRefusal={REFUSAL}
            problem={(text) => (parsePosition(text) === null ? REFUSAL : null)}
            onAccept={(text) => {
              const at = parsePosition(text);
              if (at !== null) put({ ...typed.guide, at });
            }}
            onClose={(byKey) => {
              type(null);
              if (byKey) focus(typed.guide);
            }}
          />
        </div>
      )}
    </div>
  );
}

const NAMES: Record<Axis, string> = { x: 'Left', y: 'Top' };
const REFUSAL = 'Type a number of pixels.';

const positionText = ({ axis, at }: Guide) => `${NAMES[axis]} ${String(at)}`;

/** The position typed, in whole pixels; null when it is not one. */
function parsePosition(text: string): number | null {
  const typed = text.trim();
  if (!/^[+-]?\d{1,6}([.,]\d*)?$/.test(typed)) return null;
  return Math.round(Number(typed.replace(',', '.'))) + 0;
}

function onGuide({ axis, at }: Guide, along: number, placement: Placement): Point {
  const position = dashboardToPointer({ x: at, y: at }, placement)[axis];
  return axis === 'x' ? { x: position, y: along } : { x: along, y: position };
}

/** Beside the point, on its other side where the area ends; always in the area. */
function beside({ x, y }: Point, size: Size, area: Size): { left: number; top: number } {
  const place = (from: number, length: number, room: number) => {
    const start = from + GAP + length > room ? from - GAP - length : from + GAP;
    return Math.max(RULER_SIZE, Math.min(start, room - length));
  };
  return { left: place(x, size.width, area.width), top: place(y, size.height, area.height) };
}

/** A ruler; dragging out of it `gives` guides of that axis. */
function Ruler({ gives, children }: { gives: Axis; children: React.ReactNode }) {
  const top = gives === 'y';
  return (
    <div
      role="button"
      tabIndex={0}
      className={classes['ruler']}
      aria-label={top ? 'Add a horizontal guide' : 'Add a vertical guide'}
      title={`Drag a guide out of the ruler, or press Enter.\nShift + R hides rulers and guides.`}
      {...{ [RULER_ATTRIBUTE]: gives }}
      style={
        top
          ? { left: 0, right: 0, height: RULER_SIZE, borderBottom: BORDER, cursor: 'ns-resize' }
          : { top: 0, bottom: 0, width: RULER_SIZE, borderRight: BORDER, cursor: 'ew-resize' }
      }
      // The items' menu has nothing for it.
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      {children}
    </div>
  );
}

interface MarksProps {
  readonly scale: number;
  readonly devicePixelRatio: number;
  readonly measures: Axis;
  /** Where the dashboard's edge is along the ruler, in CSS pixels, and the ruler's length. */
  readonly origin: number;
  readonly length: number;
  /** The extent of the selection, in dashboard pixels; null without one. */
  readonly from: number | null;
  readonly size: number;
}

/** What a ruler shows. Only plain numbers go in, so that a live frame does not draw it again. */
const Marks = memo(function Marks({
  scale,
  devicePixelRatio,
  measures,
  origin,
  length,
  from,
  size,
}: MarksProps) {
  const across = measures === 'x';
  const marks = rulerMarks(scale, origin, length);
  const lines = marks.map(({ at, numbered }) => {
    const { start, width } = crispLine(origin + at * scale, devicePixelRatio);
    const long = numbered ? RULER_SIZE : 5;
    const [s, w, l, edge] = [start, width, long, RULER_SIZE - long].map(String);
    return across
      ? `M${String(s)} ${String(edge)}h${String(w)}v${String(l)}h-${String(w)}z`
      : `M${String(edge)} ${String(s)}v${String(w)}h${String(l)}v-${String(w)}z`;
  });
  const extent = { start: origin + (from ?? 0) * scale, length: Math.max(1, size * scale) };
  return (
    <svg aria-hidden width="100%" height="100%" style={{ display: 'block' }}>
      {from !== null && (
        <rect
          data-testid="ruler-extent"
          data-axis={measures}
          data-from={from}
          data-to={from + size}
          fill="var(--mantine-color-blue-5)"
          fillOpacity={0.45}
          {...(across
            ? { x: extent.start, y: 0, width: extent.length, height: RULER_SIZE }
            : { x: 0, y: extent.start, width: RULER_SIZE, height: extent.length })}
        />
      )}
      <path d={lines.join('')} fill="var(--mantine-color-dark-3)" />
      {marks
        .filter(({ numbered }) => numbered)
        .map(({ at }) => {
          const position = origin + at * scale;
          const [x, y] = across ? [position + 3, 9] : [9, position - 3];
          return (
            <text
              key={at}
              data-testid="ruler-number"
              x={x}
              y={y}
              fontSize={9}
              fill="var(--mantine-color-dark-0)"
              transform={across ? undefined : `rotate(-90 ${String(x)} ${String(y)})`}
              style={{ userSelect: 'none' }}
            >
              {at}
            </text>
          );
        })}
    </svg>
  );
});

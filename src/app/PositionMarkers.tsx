import { Box, Paper, Text } from '@mantine/core';
import type { Point } from '../renderer/geometry';
import type { PositionMarker } from './position-hint';

/** How far into the outline a marker sits, and how close the pointer is for its hint, in CSS pixels. */
const INSET = 10;
const HINT_WIDTH = 280;

interface Marked {
  readonly path: string;
  /** The outline's corners in CSS pixels, from the top-left one clockwise. */
  readonly corners: readonly Point[];
  readonly marker: PositionMarker;
}

/**
 * The marks on the outlines' top-right corners, and the hint of the one under the pointer. They take
 * no pointer events, so a press on one is a press on what lies there.
 */
export function PositionMarkers({
  marked,
  pointer,
}: {
  marked: readonly Marked[];
  /** Null while there is no pointer to show a hint to. */
  pointer: Point | null;
}) {
  const placed = marked.map((entry) => ({ ...entry, at: markerPlace(entry.corners) }));
  const hinted =
    pointer === null
      ? undefined
      : placed.find(({ at }) => Math.hypot(at.x - pointer.x, at.y - pointer.y) <= INSET);
  return (
    <>
      {placed.map(({ path, at, marker }) => (
        <Box
          key={path}
          component="span"
          role="img"
          aria-label={marker.hint.join(' ')}
          data-testid="position-marker"
          data-path={path}
          pos="absolute"
          left={at.x}
          top={at.y}
          px={3}
          bg="blue.8"
          c="white"
          fz={12}
          lh="14px"
          style={{ transform: 'translate(-50%, -50%)', borderRadius: 7, pointerEvents: 'none' }}
        >
          {marker.glyph}
        </Box>
      ))}
      {hinted !== undefined && (
        <Paper
          role="tooltip"
          shadow="md"
          withBorder
          px="xs"
          py={4}
          pos="absolute"
          w={HINT_WIDTH}
          style={{
            // Under the marker, but never cut off at the canvas area's sides or bottom.
            left: `clamp(0px, ${String(hinted.at.x - HINT_WIDTH / 2)}px, 100% - ${String(HINT_WIDTH)}px)`,
            top: `min(${String(hinted.at.y + INSET)}px, 100% - 5rem)`,
            pointerEvents: 'none',
          }}
        >
          {hinted.marker.hint.map((line, index) => (
            <Text key={index} size="xs">
              {line}
            </Text>
          ))}
        </Paper>
      )}
    </>
  );
}

/** Inside the top-right corner, whatever the outline's turn. */
function markerPlace([topLeft, topRight, , bottomLeft]: readonly Point[]): Point {
  if (topLeft === undefined || topRight === undefined || bottomLeft === undefined) {
    throw new Error('An outline has four corners');
  }
  const towards = (from: Point, to: Point) => {
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const part = length === 0 ? 0 : Math.min(INSET, length / 2) / length;
    return { x: (to.x - from.x) * part, y: (to.y - from.y) * part };
  };
  const across = towards(topRight, topLeft);
  const down = towards(topLeft, bottomLeft);
  return { x: topRight.x + across.x + down.x, y: topRight.y + across.y + down.y };
}

import { itemAtPath } from '../model/containers';
import type { Item } from '../model/dashboard';
import { applyMatrix } from '../renderer/geometry';
import { outlineCorners, type ItemOutline } from '../renderer/item-outlines';
import { dashboardToPointer, type Placement } from './dashboard-point';

/**
 * Marks the images that show none, which SimHub draws as nothing: on the editor's canvas only, so
 * not part of the screen's drawing.
 */
export function ImagePlaceholders({
  items,
  outlines,
  placement,
}: {
  items: readonly Item[];
  outlines: readonly ItemOutline[];
  placement: Placement;
}) {
  return outlines.map((outline, index) => {
    const item = itemAtPath(items, outline.path);
    if (outline.hidden || item?.kind !== 'ImageItem') return null;
    const { Image } = item.props;
    // SimHub writes "None" for no image.
    if (Image !== undefined && Image !== '' && Image !== 'None') return null;
    const { box, matrix } = outline;
    const corners = outlineCorners(outline).map((point) => dashboardToPointer(point, placement));
    const centre = dashboardToPointer(
      applyMatrix(matrix, { x: box.left + box.width / 2, y: box.top + box.height / 2 }),
      placement,
    );
    return (
      <g key={index} data-testid="image-placeholder" stroke="#909090">
        <polygon
          points={corners.map(({ x, y }) => `${String(x)},${String(y)}`).join(' ')}
          fill="#909090"
          fillOpacity={0.2}
          strokeDasharray="4 3"
        />
        <text
          x={centre.x}
          y={centre.y}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={12}
          stroke="none"
          fill="#909090"
        >
          Image
        </text>
      </g>
    );
  });
}

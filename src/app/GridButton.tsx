import classes from './Guides.module.css';
import { RULER_SIZE } from './ruler-marks';

/** Where the two rulers meet. */
export function GridButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      className={classes['grid']}
      style={{ width: RULER_SIZE, height: RULER_SIZE }}
      aria-label="Guides from a grid"
      title="Guides from a grid"
      aria-haspopup="dialog"
      onClick={onClick}
      onPointerDown={(event) => {
        event.stopPropagation();
      }}
      // Space presses it: the canvas would take it for panning.
      onKeyDown={(event) => {
        if (event.key === ' ') event.stopPropagation();
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <svg aria-hidden width={10} height={10} viewBox="0 0 10 10" fill="none" stroke="currentColor">
        <path d="M0.5 0.5h9v9h-9zM3.5 0v10M6.5 0v10M0 3.5h10M0 6.5h10" />
      </svg>
    </button>
  );
}

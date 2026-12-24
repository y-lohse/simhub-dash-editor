import { SegmentedControl, Tooltip } from '@mantine/core';
import { useEffect } from 'react';
import { isTextField } from './text-field';

/** Live runs the formulas; static draws the values the file writes. */
export type CanvasMode = 'live' | 'static';

interface Props {
  mode: CanvasMode;
  onModeChange: (mode: CanvasMode) => void;
  /** Preview is always live, so the mode cannot be changed in it. */
  preview: boolean;
}

const MODES: { value: CanvasMode; label: string }[] = [
  { value: 'live', label: 'Live' },
  { value: 'static', label: 'Static' },
];

/** The canvas mode, also switched by the S key. */
export function ModeControl({ mode, onModeChange, preview }: Props) {
  useEffect(() => {
    if (preview) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      if (!isModeKey(event) || isTextField(event.target)) return;
      // Firefox can be set to search the page as soon as a letter is typed.
      event.preventDefault();
      onModeChange(mode === 'live' ? 'static' : 'live');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mode, onModeChange, preview]);

  return (
    <Tooltip
      label={
        preview ? 'Preview is always live' : "Static shows the file's values, without formulas (S)"
      }
    >
      <SegmentedControl
        size="xs"
        aria-label="Canvas mode"
        aria-keyshortcuts="S"
        data={MODES}
        value={mode}
        disabled={preview}
        onChange={(value) => {
          onModeChange(value === 'static' ? 'static' : 'live');
        }}
      />
    </Tooltip>
  );
}

/** The letter S as the layout types it; its place on a layout without Latin letters. */
function isModeKey({ key, code }: KeyboardEvent): boolean {
  return key.toLowerCase() === 's' || (code === 'KeyS' && !/^[a-z]$/i.test(key));
}

import { useLayoutEffect, useMemo, useRef } from 'react';
import { itemAtPath } from '../model/containers';
import type { Dashboard, Screen } from '../model/dashboard';
import { editedText } from '../renderer/edited-text';
import { multiply, translation } from '../renderer/geometry';
import { opacityFraction } from '../renderer/item-placement';
import { itemOutlines } from '../renderer/item-outlines';
import { sharedProperties } from '../renderer/item-properties';
import { baseSize, type ScreenAssets } from '../renderer/render-screen';
import type { Placement } from './dashboard-point';
import { TEXT_EDITOR_ATTRIBUTE, type TextEdit } from './use-text-edit';

interface Props {
  dashboard: Dashboard;
  /** The screen as drawn, with the text that is typed. */
  screen: Screen;
  assets: ScreenAssets<ImageBitmap | HTMLCanvasElement>;
  placement: Placement;
  edit: TextEdit;
}

/** The field over the text being typed, laid out and turned as the canvas draws it. */
export function TextEditor({ dashboard, screen, assets, placement, edit }: Props) {
  const field = useRef<HTMLTextAreaElement>(null);
  const measuring = useMemo(() => document.createElement('canvas').getContext('2d'), []);
  const path = edit.editing?.path;
  const text = edit.editing?.text ?? '';
  const outlines = useMemo(() => {
    const base = baseSize(dashboard);
    return base === null ? [] : itemOutlines(base, screen, assets);
  }, [dashboard, screen, assets]);
  const outline = outlines.find((candidate) => !candidate.copy && candidate.path === path);
  const item = path === undefined ? undefined : itemAtPath(screen.Items ?? [], path);
  const shown = outline !== undefined && item?.kind === 'TextItem' && measuring !== null;

  useLayoutEffect(() => {
    if (!shown) return;
    // The canvas must not scroll to show the field.
    field.current?.focus({ preventScroll: true });
    field.current?.select();
  }, [shown, path]);

  if (path === undefined || !shown) return null;
  const layout = editedText(measuring, outline.box, item.props, assets.fonts, text);
  const { left, top, width, height } = layout.box;
  const zoom = { a: placement.scale, b: 0, c: 0, d: placement.scale, e: 0, f: 0 };
  const { a, b, c, d, e, f } = multiply(
    multiply(translation(placement.left, placement.top), zoom),
    multiply(outline.matrix, translation(left, top)),
  );
  // Its own and its containers'.
  const segments = path.split('.');
  const opacity = segments.reduce((product, _, i) => {
    const holder = itemAtPath(screen.Items ?? [], segments.slice(0, i + 1).join('.'));
    // A blinking item is transparent half the time, which would hide what is typed.
    if (holder === undefined || holder.props['BlinkEnabled'] === true) return product;
    return product * opacityFraction(sharedProperties(holder));
  }, 1);

  return (
    <textarea
      ref={field}
      {...{ [TEXT_EDITOR_ATTRIBUTE]: true }}
      aria-label="Text on the canvas"
      autoComplete="off"
      spellCheck={false}
      wrap={layout.wrap === 'none' ? 'off' : 'soft'}
      value={text}
      onChange={(event) => {
        edit.write(event.currentTarget.value);
      }}
      onBlur={(event) => {
        // Leaving the window leaves the field focused in it.
        if (document.activeElement !== event.currentTarget) edit.finish();
      }}
      onKeyDown={(event) => {
        // Esc also ends the composition of a character.
        if (event.nativeEvent.isComposing || event.key !== 'Escape') return;
        // The canvas has its own use for Esc.
        event.preventDefault();
        event.stopPropagation();
        edit.finish();
      }}
      // The browser's own menu, to paste.
      onContextMenu={(event) => {
        event.stopPropagation();
      }}
      onScroll={(event) => {
        event.currentTarget.scrollTop = 0;
        event.currentTarget.scrollLeft = 0;
      }}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width,
        height,
        transformOrigin: '0 0',
        transform: `matrix(${[a, b, c, d, e, f].join(', ')})`,
        boxSizing: 'content-box',
        margin: 0,
        padding: 0,
        border: 0,
        outline: 'none',
        background: 'transparent',
        resize: 'none',
        overflow: 'hidden',
        font: layout.font,
        lineHeight: `${String(layout.lineHeight)}px`,
        letterSpacing: layout.letterSpacing,
        textAlign: layout.textAlign,
        color: layout.color,
        caretColor: layout.color,
        opacity,
        whiteSpace: layout.wrap === 'none' ? 'pre' : 'pre-wrap',
        overflowWrap: layout.wrap === 'anywhere' ? 'anywhere' : 'normal',
        tabSize: 1,
      }}
    />
  );
}

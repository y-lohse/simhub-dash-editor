import { fileURLToPath } from 'node:url';
import { createCanvas, GlobalFonts, type SKRSContext2D } from '@napi-rs/canvas';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { TextItemProps } from '../model/dashboard';
import { renderScreen } from './render-screen';
import { drawText, type TextFonts } from './text-item';
import { NO_WIDGETS } from './test-fixtures/no-widgets';

const TEXT = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.TextItem, SimHub.Plugins';
// TurretRoad-Regular.ttf: baseline 0.85 em, line spacing 1.093 em (font-faces.test.ts).
const TURRET_ROAD: TextFonts = {
  families: new Map([['turret road', 'Turret Road']]),
  simhubNames: new Map(),
  lineMetrics: new Map([['turret road', { baseline: 0.85, lineSpacing: 1.093 }]]),
};
const box = { left: 10, top: 10, width: 180, height: 80 };

beforeAll(() => {
  GlobalFonts.registerFromPath(
    fileURLToPath(new URL('../model/test-fixtures/TurretRoad-Regular.ttf', import.meta.url)),
    'Turret Road',
  );
});

interface TextCall {
  text: string;
  x: number;
  y: number;
  font: string;
  fillStyle: unknown;
  textAlign: string;
  transform: number[];
}

function draw(props: Partial<TextItemProps>, fonts: TextFonts = TURRET_ROAD) {
  const ctx = createCanvas(200, 100).getContext('2d');
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, 200, 100);
  const calls: TextCall[] = [];
  const fillText = ctx.fillText.bind(ctx);
  vi.spyOn(ctx, 'fillText').mockImplementation((text, x, y, maxWidth) => {
    const { a, b, c, d, e, f } = ctx.getTransform();
    calls.push({
      text,
      x,
      y,
      font: ctx.font,
      fillStyle: ctx.fillStyle,
      textAlign: ctx.textAlign,
      transform: [a, b, c, d, e, f],
    });
    if (maxWidth === undefined) fillText(text, x, y);
    else fillText(text, x, y, maxWidth);
  });
  const warnings: string[] = [];
  drawText(
    ctx,
    box,
    { $type: TEXT, Font: 'Turret Road', FontSize: 20, Text: 'Ag', ...props },
    fonts,
    'TextItem "t"',
    warnings,
  );
  return { ctx, calls, warnings, painted: paintedIn(ctx) };
}

/** Whether anything but black is painted in the area (inclusive). */
function paintedIn(ctx: SKRSContext2D) {
  return (x0: number, y0: number, x1: number, y1: number) => {
    const { data } = ctx.getImageData(x0, y0, x1 - x0 + 1, y1 - y0 + 1);
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] !== 0 || data[i + 1] !== 0 || data[i + 2] !== 0) return true;
    }
    return false;
  };
}

function width(ctx: SKRSContext2D, text: string): number {
  return ctx.measureText(text).width;
}

describe('drawText', () => {
  it('draws Text in TextColor with the item font and size', () => {
    const { calls, warnings } = draw({ TextColor: '#FF2060E0', FontWeight: 'Bold' });
    expect(calls).toEqual([
      {
        text: 'Ag',
        x: 10,
        y: 10 + 17,
        font: 'bold 20px "Turret Road", sans-serif',
        fillStyle: '#2060e0',
        textAlign: 'left',
        transform: [1, 0, 0, 1, 0, 0],
      },
    ]);
    expect(warnings).toEqual([]);
  });

  it('uses SimHub’s defaults: white, size 20, top left, no wrapping', () => {
    const { calls } = draw({ FontSize: undefined, Text: 'aa bb cc dd ee ff gg hh ii jj kk ll' });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ x: 10, y: 10 + 17, fillStyle: '#ffffff' });
    expect(calls[0]?.font).toBe('20px "Turret Road", sans-serif');
  });

  it('draws nothing for an item without Text', () => {
    const { calls, painted } = draw({ Text: undefined });
    expect(calls.map((call) => call.text)).toEqual(['']);
    expect(painted(0, 0, 199, 99)).toBe(false);
  });

  it('inks each line rightwards from its x (left text alignment)', () => {
    // "WW" fits, so nothing is clipped: ink left of x 10 would show.
    const { painted } = draw({ Text: 'WW' });
    expect(painted(0, 0, 9, 99)).toBe(false);
    expect(painted(10, 10, 19, 40)).toBe(true);
    expect(painted(60, 0, 199, 99)).toBe(false);
  });

  it('aligns the line box with the font’s line metrics', () => {
    // Line box 21.86 tall, baseline 17 below its top.
    const { ctx, calls } = draw({ HorizontalAlignment: 2, VerticalAlignment: 2 });
    expect(calls[0]?.x).toBeCloseTo(190 - width(ctx, 'Ag'), 5);
    expect(calls[0]?.y).toBeCloseTo(90 - 21.86 + 17, 5);
    const centred = draw({ HorizontalAlignment: 1, VerticalAlignment: 1 });
    expect(centred.calls[0]?.x).toBeCloseTo(100 - width(ctx, 'Ag') / 2, 5);
    expect(centred.calls[0]?.y).toBeCloseTo(50 - 21.86 / 2 + 17, 5);
  });

  it('aligns inside the box minus TextPadding, ignoring negative padding', () => {
    const padding = { PaddingLeft: 30, PaddingTop: 5, PaddingRight: 40, PaddingBottom: 15 };
    const { ctx, calls } = draw({
      TextPadding: padding,
      HorizontalAlignment: 2,
      VerticalAlignment: 2,
    });
    expect(calls[0]?.x).toBeCloseTo(190 - 40 - width(ctx, 'Ag'), 5);
    expect(calls[0]?.y).toBeCloseTo(90 - 15 - 21.86 + 17, 5);
    const topLeft = draw({ TextPadding: padding });
    expect(topLeft.calls[0]).toMatchObject({ x: 40, y: 15 + 17 });
    const negative = draw({ TextPadding: { PaddingLeft: -20, PaddingTop: -20 } });
    expect(negative.calls[0]).toMatchObject({ x: 10, y: 10 + 17 });
  });

  it('wraps with TextWrapping 2 and spaces lines by the line spacing', () => {
    const { calls } = draw({ Text: 'Wrap these words over lines', TextWrapping: 2 });
    expect(calls.length).toBeGreaterThan(1);
    calls.forEach((call, index) => {
      expect(call.x).toBe(10);
      expect(call.y).toBeCloseTo(10 + 17 + index * 21.86, 5);
    });
    expect(calls.map((call) => call.text).join('')).toBe('Wrap these words over lines');
  });

  it('clips overflowing text to the box minus TextPadding', () => {
    const { painted } = draw({
      Text: 'WWWWWWWWWWWWWWWW',
      FontSize: 40,
      TextPadding: { PaddingLeft: 40, PaddingRight: 40, PaddingTop: 20 },
      HorizontalAlignment: 1,
    });
    expect(painted(10, 10, 49, 89)).toBe(false);
    expect(painted(151, 10, 189, 89)).toBe(false);
    expect(painted(10, 10, 189, 29)).toBe(false);
    expect(painted(50, 30, 150, 89)).toBe(true);
  });

  it('clips only when the text does not fit, as WPF does', () => {
    const clips = (props: Partial<TextItemProps>) => {
      const ctx = createCanvas(200, 100).getContext('2d');
      const clip = vi.spyOn(ctx, 'clip');
      drawText(
        ctx,
        box,
        { $type: TEXT, Font: 'Turret Road', FontSize: 20, ...props },
        TURRET_ROAD,
        't',
        [],
      );
      return clip.mock.calls.length;
    };
    expect(clips({ Text: 'Ag' })).toBe(0);
    expect(clips({ Text: 'Ag', TextPadding: { PaddingTop: 70 } })).toBe(1);
    expect(clips({ Text: 'WWWWWWWWWWWWWWWW' })).toBe(1);
  });

  it('uses the browser font’s ascent and descent for a font without line metrics', () => {
    const fallback = { families: new Map(), simhubNames: new Map(), lineMetrics: new Map() };
    const { ctx, calls } = draw({ Font: 'Arial', VerticalAlignment: 2 }, fallback);
    ctx.font = calls[0]?.font ?? '';
    const measured = ctx.measureText('');
    expect(calls[0]?.font).toBe('20px sans-serif');
    expect(calls[0]?.y).toBeCloseTo(90 - measured.fontBoundingBoxDescent, 5);
  });

  it('warns about values it cannot draw', () => {
    expect(draw({ TextColor: 'white' })).toMatchObject({
      calls: [],
      warnings: ['TextItem "t" has an invalid TextColor "white"; no text is drawn.'],
    });
    expect(draw({ FontSize: 0 })).toMatchObject({
      calls: [],
      warnings: ['TextItem "t" has FontSize 0, which is not positive; no text is drawn.'],
    });
    const { calls, warnings } = draw({
      HorizontalAlignment: 3,
      VerticalAlignment: -1,
      TextWrapping: 5,
    });
    expect(calls[0]).toMatchObject({ x: 10, y: 10 + 17 });
    expect(warnings).toEqual([
      'TextItem "t" has HorizontalAlignment 3, which is not 0, 1 or 2; drawn as 0.',
      'TextItem "t" has VerticalAlignment -1, which is not 0, 1 or 2; drawn as 0.',
      'TextItem "t" has TextWrapping 5, which is not a WPF TextWrapping; drawn without wrapping.',
    ]);
  });

  it('centres each glyph at its cell centre and applies padding, alignment and styling', () => {
    const { ctx, calls, warnings } = draw({
      UseMonospacedText: true,
      Text: 'W.:',
      TextPadding: { PaddingLeft: 30, PaddingTop: 5, PaddingRight: 40, PaddingBottom: 15 },
      HorizontalAlignment: 2,
      VerticalAlignment: 2,
      TextColor: '#FF2060E0',
      FontWeight: 'Bold',
    });
    // The 80 px row ends at x=150 and the 21.86 px line box ends at y=75.
    expect(calls.map(({ text }) => text)).toEqual(['W', '.', ':']);
    for (const [index, call] of calls.entries()) {
      expect(call).toMatchObject({
        textAlign: 'left',
        transform: [1, 0, 0, 1, 0, 0],
        font: 'bold 20px "Turret Road", sans-serif',
        fillStyle: '#2060e0',
      });
      expect(call.x + width(ctx, call.text) / 2).toBe([90, 120, 140][index]);
      expect(call.y).toBeCloseTo(70.14, 5);
    }
    expect(warnings).toEqual([]);
  });

  it('paints beyond narrow cell boundaries without squeezing or clipping glyphs', () => {
    const { painted } = draw({
      UseMonospacedText: true,
      Text: 'WW',
      CharWidth: 4,
      TextPadding: { PaddingLeft: 30 },
    });
    expect(painted(30, 10, 39, 39)).toBe(true);
    expect(painted(48, 10, 60, 39)).toBe(true);
  });

  it.each([0, 2])(
    'warns for TextWrapping %i and draws only explicit rows of cells',
    (TextWrapping) => {
      const { calls, warnings } = draw({
        UseMonospacedText: true,
        TextWrapping,
        Text: 'WWWWW\r\nW',
      });
      expect(calls.map(({ text }) => text)).toEqual(['W', 'W', 'W', 'W', 'W', 'W']);
      expect(calls.slice(0, 5).map(({ y }) => y)).toEqual([27, 27, 27, 27, 27]);
      expect(calls[5]?.y).toBeCloseTo(48.86, 5);
      expect(warnings).toEqual([
        'TextItem "t" uses TextWrapping with UseMonospacedText; drawn without wrapping.',
      ]);
    },
  );

  it('warns about what is not drawn yet', () => {
    expect(draw({ UseMonospacedText: true, ShadowDepth: 3 }).warnings).toEqual([
      'TextItem "t" has a text shadow (ShadowDepth, ShadowBlur), which is not drawn yet.',
    ]);
    expect(draw({ ShadowBlur: 2 }).warnings).toHaveLength(1);
  });

  it.each([false, true])(
    'warns once about a TextMask that is not empty, with UseMonospacedText %s',
    (UseMonospacedText) => {
      expect(draw({ UseMonospacedText }).warnings).toEqual([]);
      expect(draw({ UseMonospacedText, TextMask: '' }).warnings).toEqual([]);
      for (const TextMask of ['0000000000', '88:88', ' ']) {
        expect(draw({ UseMonospacedText, TextMask }).warnings).toEqual([
          'TextItem "t" has a text mask (TextMask), which is not drawn yet.',
        ]);
      }
    },
  );
});

describe('renderScreen with a TextItem', () => {
  it.each([false, true])('draws the background and border with UseMonospacedText %s', (mono) => {
    const ctx = createCanvas(200, 100).getContext('2d');
    const { warnings } = renderScreen(
      ctx,
      { width: 200, height: 100 },
      { BaseWidth: 200, BaseHeight: 100, BackgroundColor: '#FF000000' },
      {
        BackgroundColor: '#FF000000',
        Items: [
          {
            kind: 'TextItem',
            props: {
              $type: TEXT,
              Name: 't',
              Visible: true,
              Left: box.left,
              Top: box.top,
              Width: box.width,
              Height: box.height,
              Font: 'Turret Road',
              Text: 'WWWW',
              UseMonospacedText: mono,
              FontSize: 60,
              BackgroundColor: '#FF3A3A3A',
              BorderStyle: { BorderColor: '#FFFFCB31', BorderLeft: 10 },
            },
          },
        ],
      },
      { fonts: TURRET_ROAD, images: new Map(), ...NO_WIDGETS },
    );
    const pixel = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data];
    expect(pixel(185, 85)).toEqual([0x3a, 0x3a, 0x3a, 255]);
    expect(pixel(12, 30)).toEqual([0xff, 0xcb, 0x31, 255]);
    expect(paintedIn(ctx)(20, 10, 189, 89)).toBe(true);
    expect(warnings).toEqual([]);
  });
});

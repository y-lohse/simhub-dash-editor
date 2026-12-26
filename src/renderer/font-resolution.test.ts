import { createCanvas } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import type { DashboardFile, DashboardPackage, Item, TextItemProps } from '../model/dashboard';
import type { LoadedFonts } from './font-faces';
import { cssFont, fontWarnings, resolveFont } from './font-resolution';

const TEXT = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.TextItem, SimHub.Plugins';

const families = new Map([['jetbrains mono', 'JetBrains Mono']]);

function text(props: Partial<TextItemProps>): TextItemProps {
  return { $type: TEXT, Name: 'speed', Visible: true, ...props };
}

describe('resolveFont', () => {
  it('uses a loaded family, as the font file spells it, ignoring case', () => {
    expect(
      resolveFont(text({ Font: 'jetBrains MONO' }), { families: families, simhubNames: new Map() }),
    ).toEqual({
      font: { family: '"JetBrains Mono", sans-serif', weight: 400, style: 'normal' },
      problems: [],
    });
  });

  it('falls back to sans-serif for a family that is not loaded, naming the loaded ones', () => {
    // Out of order: the list in the message is sorted, whatever order the files came in.
    const fonts = new Map([
      ['new x digital tfb', 'New X Digital tfb'],
      ['d-din condensed', 'D-DIN Condensed'],
    ]);
    expect(
      resolveFont(text({ Font: 'D-DIN DINCondensed' }), {
        families: fonts,
        simhubNames: new Map(),
      }),
    ).toEqual({
      font: { family: 'sans-serif', weight: 400, style: 'normal' },
      problems: [
        `Font "D-DIN DINCondensed", which is not one of the dashboard's loaded fonts (D-DIN Condensed, New X Digital tfb); drawn with sans-serif`,
      ],
    });
    expect(
      resolveFont(text({ Font: 'Arial' }), { families: new Map(), simhubNames: new Map() })
        .problems,
    ).toEqual([
      `Font "Arial", which is not one of the dashboard's loaded fonts (none); drawn with sans-serif`,
    ]);
  });

  it('falls back to sans-serif when the item has no Font', () => {
    for (const Font of [undefined, '']) {
      expect(resolveFont(text({ Font }), { families: families, simhubNames: new Map() })).toEqual({
        font: { family: 'sans-serif', weight: 400, style: 'normal' },
        problems: ['no Font; drawn with sans-serif'],
      });
    }
  });

  it('maps every WPF weight name, ignoring case', () => {
    const weights: Record<string, number> = {
      Thin: 100,
      ExtraLight: 200,
      UltraLight: 200,
      Light: 300,
      Normal: 400,
      Regular: 400,
      Medium: 500,
      DemiBold: 600,
      SemiBold: 600,
      Bold: 700,
      ExtraBold: 800,
      UltraBold: 800,
      Black: 900,
      Heavy: 900,
      ExtraBlack: 950,
      UltraBlack: 950,
      bOLD: 700,
    };
    for (const [FontWeight, weight] of Object.entries(weights)) {
      const resolved = resolveFont(text({ Font: 'JetBrains Mono', FontWeight }), {
        families: families,
        simhubNames: new Map(),
      });
      expect(resolved, FontWeight).toEqual({
        font: { family: '"JetBrains Mono", sans-serif', weight, style: 'normal' },
        problems: [],
      });
    }
  });

  it('takes a numeric weight from 1 to 999', () => {
    const weight = (FontWeight: string) =>
      resolveFont(text({ Font: 'JetBrains Mono', FontWeight }), {
        families: families,
        simhubNames: new Map(),
      });
    expect(weight('1').font.weight).toBe(1);
    expect(weight('350').font.weight).toBe(350);
    expect(weight('999').font.weight).toBe(999);
    for (const invalid of ['0', '1000', '-5', '4.5', 'Bolder', '']) {
      expect(weight(invalid), invalid).toEqual({
        font: { family: '"JetBrains Mono", sans-serif', weight: 400, style: 'normal' },
        problems: [`FontWeight "${invalid}", which is not a WPF font weight; drawn as Normal`],
      });
    }
  });

  it('maps the WPF styles, ignoring case', () => {
    const style = (FontStyle: string) =>
      resolveFont(text({ Font: 'JetBrains Mono', FontStyle }), {
        families: families,
        simhubNames: new Map(),
      });
    expect(style('Normal').font.style).toBe('normal');
    expect(style('Italic').font.style).toBe('italic');
    expect(style('oblique').font.style).toBe('oblique');
    expect(style('Slanted')).toEqual({
      font: { family: '"JetBrains Mono", sans-serif', weight: 400, style: 'normal' },
      problems: ['FontStyle "Slanted", which is not a WPF font style; drawn as Normal'],
    });
  });

  it('reports every problem of an item', () => {
    const { problems } = resolveFont(
      text({ Font: 'Arial', FontWeight: 'Fat', FontStyle: 'Wavy' }),
      { families, simhubNames: new Map() },
    );
    expect(problems).toHaveLength(3);
  });

  describe('cssFont', () => {
    it('builds a font value the canvas accepts', () => {
      const font = {
        family: '"JetBrains Mono", sans-serif',
        weight: 700,
        style: 'italic',
      } as const;
      expect(cssFont(font, 24)).toBe('italic 700 24px "JetBrains Mono", sans-serif');
      const ctx = createCanvas(10, 10).getContext('2d');
      ctx.font = cssFont(font, 24);
      expect(ctx.font).toBe('italic bold 24px "JetBrains Mono", sans-serif');
    });
  });

  it('escapes quotes and backslashes in the family name', () => {
    const odd = 'A "B" \\C';
    const { font } = resolveFont(text({ Font: odd }), {
      families: new Map([[odd.toLowerCase(), odd]]),
      simhubNames: new Map(),
    });
    expect(font.family).toBe('"A \\"B\\" \\\\C", sans-serif');
  });
});

describe('fontWarnings', () => {
  const textItem = (props: Partial<TextItemProps>): Item => ({
    kind: 'TextItem',
    props: text(props),
  });
  const file = (fileName: string, items: Item[]): DashboardFile => ({
    fileName,
    dashboard: { Screens: [{ Name: 'Main', Items: items }] },
    metadata: null,
    images: null,
  });
  const loaded: LoadedFonts = {
    families,
    simhubNames: new Map(),
    offered: [],
    lineMetrics: new Map(),
    weights: new Map(),
    faces: [],
    warnings: [],
  };

  it('counts each problem once per file, over its screens and nested items', () => {
    const dashboardPackage: DashboardPackage = {
      folderName: 'Dash',
      main: file('Dash.djson', [
        textItem({ Font: 'JetBrains Mono', FontWeight: 'Bold' }),
        textItem({ Font: 'Arial' }),
        {
          kind: 'Layer',
          props: {
            $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.Layer, SimHub.Plugins',
            Childrens: [
              {
                kind: 'GroupItem',
                props: {
                  $type:
                    'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.GroupItem, SimHub.Plugins',
                  Childrens: [textItem({ Font: 'Arial', FontWeight: 'Fat' })],
                },
              },
            ],
          },
        },
      ]),
      widgets: [file('Z.djson', [textItem({})]), file('A.djson', [textItem({ Font: 'Arial' })])],
      fonts: [],
      otherFiles: [],
    };
    expect(fontWarnings(dashboardPackage, loaded)).toEqual([
      `Dash.djson: 2 text items have Font "Arial", which is not one of the dashboard's loaded fonts (JetBrains Mono); drawn with sans-serif.`,
      'Dash.djson: 1 text item has FontWeight "Fat", which is not a WPF font weight; drawn as Normal.',
      `A.djson: 1 text item has Font "Arial", which is not one of the dashboard's loaded fonts (JetBrains Mono); drawn with sans-serif.`,
      'Z.djson: 1 text item has no Font; drawn with sans-serif.',
    ]);
  });

  it('has nothing to say when every text item uses a loaded font', () => {
    const dashboardPackage: DashboardPackage = {
      folderName: 'Dash',
      main: file('Dash.djson', [textItem({ Font: 'JetBrains Mono' })]),
      widgets: [],
      fonts: [],
      otherFiles: [],
    };
    expect(fontWarnings(dashboardPackage, loaded)).toEqual([]);
  });
});

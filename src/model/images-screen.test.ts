import { readFileSync, writeFileSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { DashboardPackage, ImageDescriptor, Item } from './dashboard';
import { addImages, type NewImage } from './edit-images';
import { serializeDjson } from './export-djson';
import { readImageFile } from './image-file';
import { withImageSize } from './image-size';
import { withSetting } from './item-settings';
import { newItem } from './new-items';
import { parseDjson } from './parse-djson';

// The screen "Images" of fixtures/to-confirm/, which the owner opens in SimHub: pictures added as
// the editor adds them. UPDATE_FIXTURE=1 writes it, when the screen is not there.
const file = new URL('../../fixtures/to-confirm/to-confirm.djson', import.meta.url);
const zip = new URL('../../fixtures/to-confirm/to-confirm.djson.ressources', import.meta.url);
const SCREEN_NAME = 'Images';

/** 80 × 40, blue with a red square at the top left and a white bar along the bottom. */
function marked(type: 'image/png' | 'image/jpeg'): Uint8Array {
  const canvas = createCanvas(80, 40);
  const context = canvas.getContext('2d');
  context.fillStyle = '#2060e0';
  context.fillRect(0, 0, 80, 40);
  context.fillStyle = '#d43131';
  context.fillRect(0, 0, 20, 20);
  context.fillStyle = '#ffffff';
  context.fillRect(0, 32, 80, 8);
  return new Uint8Array(type === 'image/png' ? canvas.toBuffer(type) : canvas.toBuffer(type, 100));
}

/** The JPG with an EXIF block saying to show it turned a quarter clockwise. */
function turned(jpg: Uint8Array): Uint8Array {
  const exif = [
    // APP1, 34 bytes: "Exif", a big-endian TIFF, one entry, Orientation = 6.
    0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12,
    0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0,
  ];
  return new Uint8Array([...jpg.subarray(0, 2), ...exif, ...jpg.subarray(2)]);
}

const shapes =
  '<circle cx="20" cy="20" r="18" fill="#ffcc00"/>' +
  '<path d="M10 20l7 7 13-15" fill="none" stroke="#202020" stroke-width="4"/>';
const sized = `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 40 40">${shapes}</svg>`;
const unsized = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">${shapes}</svg>`;

const CASES = [
  { image: 'marked-png', label: 'PNG 80 x 40, AutoSize', box: null },
  { image: 'marked-jpg', label: 'JPG 80 x 40, AutoSize', box: null },
  { image: 'turned-jpg', label: 'JPG 80 x 40, EXIF rotate 90, AutoSize', box: null },
  { image: 'tick', label: 'SVG width and height 80, AutoSize', box: null },
  { image: 'tick-viewbox', label: 'SVG viewBox 40 x 40 only, AutoSize', box: null },
  { image: 'tick', label: 'the first SVG stretched to 240 x 240', box: 240 },
] as const;

function pictures(): NewImage[] {
  const jpg = marked('image/jpeg');
  return (
    [
      ['marked-png.png', marked('image/png')],
      ['marked-jpg.jpg', jpg],
      ['turned-jpg.jpg', turned(jpg)],
      ['tick.svg', strToU8(sized)],
      ['tick-viewbox.svg', strToU8(unsized)],
    ] as const
  ).map(([name, bytes]) => {
    const read = readImageFile(bytes);
    if (!read.ok) throw new Error(read.reason);
    return { name, bytes, image: read.image };
  });
}

const cell = (index: number) => ({
  left: 40 + (index % 3) * 420,
  top: 70 + Math.floor(index / 3) * 250,
});

const label = (name: string, left: number, top: number, size: number) => ({
  $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.TextItem, SimHub.Plugins',
  IsTextItem: true,
  Font: 'Turret Road',
  FontSize: size,
  Text: name,
  TextColor: '#FFC8C8C8',
  HorizontalAlignment: 0,
  VerticalAlignment: 0,
  BackgroundColor: '#00FFFFFF',
  Height: size + 10,
  Left: left,
  Top: top,
  Visible: true,
  BlinkPhasisInverted: false,
  Width: 400,
  Name: `label: ${name}`,
  RenderingSkip: 0,
  MinimumRefreshIntervalMS: 0,
});

function images(descriptors: readonly ImageDescriptor[]): Item[] {
  return CASES.map(({ image, box }, index) => {
    const { left, top } = cell(index);
    const size = box ?? 80;
    const blank = newItem(
      'ImageItem',
      `Image ${String(index + 1)}`,
      { left, top: top + 30, width: size, height: size },
      false,
    );
    const shown = withSetting(withSetting(blank, 'Image', image), 'BackgroundColor', '#FF404040');
    return box === null ? withImageSize(withSetting(shown, 'AutoSize', true), descriptors) : shown;
  });
}

function read() {
  const parsed = parseDjson(readFileSync(file), 'to-confirm.djson');
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.value;
}

/** The descriptors the editor writes for the pictures. */
function added(all: readonly NewImage[]) {
  const empty: DashboardPackage = {
    folderName: 'empty',
    main: { fileName: 'empty.djson', dashboard: {}, metadata: null, images: null },
    widgets: [],
    fonts: [],
    otherFiles: [],
  };
  return addImages(empty, 'empty.djson', all).dashboardPackage.main;
}

if (process.env['UPDATE_FIXTURE'] === '1' && !read().Screens?.some((s) => s.Name === SCREEN_NAME)) {
  const made = added(pictures());
  const descriptors = made.dashboard.Images ?? [];
  const screen = {
    RenderingSkip: 0,
    Name: SCREEN_NAME,
    InGameScreen: false,
    IdleScreen: false,
    PitScreen: false,
    ScreenId: '9b1f4e62-30d5-4c7a-8f4b-2d6a0c5e7b13',
    AllowOverlays: true,
    IsForegroundLayer: false,
    IsOverlayLayer: false,
    OverlayTriggerExpression: { Expression: '' },
    ScreenEnabledExpression: { Expression: '' },
    OverlayMaxDuration: 0,
    OverlayMinDuration: 0,
    IsBackgroundLayer: false,
    BackgroundColor: '#FF000000',
    MinimumRefreshIntervalMS: 0,
    Items: [
      label(SCREEN_NAME, 12, 6, 24),
      ...images(descriptors).flatMap((item, index) => [
        label(CASES[index]?.label ?? '', cell(index).left, cell(index).top, 14),
        item.props,
      ]),
    ],
  };
  // Added as text, so that the rest of the hand-written file stays as it is.
  const indented = (value: unknown, by: string) =>
    JSON.stringify(value, null, 2).replaceAll('\n', `\n${by}`);
  const list = descriptors.map((each) => `,\n    ${indented(each, '    ')}`).join('');
  writeFileSync(
    file,
    readFileSync(file, 'utf8')
      .replace(/("Images": \[[\s\S]*?\n {4}\})(\n {2}\])/, `$1${list}$2`)
      .replace(/\n {4}\}\n {2}\]/, `\n    },\n    ${indented(screen, '    ')}\n  ]`),
  );
  writeFileSync(
    zip,
    zipSync({
      ...unzipSync(readFileSync(zip)),
      ...Object.fromEntries((made.images ?? []).map(({ path, bytes }) => [path, bytes])),
    }),
  );
}

describe('the "Images" screen of fixtures/to-confirm', () => {
  const entries = unzipSync(readFileSync(zip));
  const names = [...new Set(CASES.map(({ image }) => image))];

  it('describes its pictures as the editor does', () => {
    const committed = (read().Images ?? []).filter(({ Name }) =>
      names.some((name) => name === Name),
    );
    const again = added(
      committed.map(({ Name, Extension }) => {
        const bytes = entries[`${Name ?? ''}${Extension ?? ''}`] ?? new Uint8Array();
        const picture = readImageFile(bytes);
        if (!picture.ok) throw new Error(picture.reason);
        return { name: Name ?? '', bytes, image: picture.image };
      }),
    );
    expect(committed).toHaveLength(names.length);
    expect(committed).toEqual(again.dashboard.Images);
  });

  it('shows them as the editor adds them', () => {
    const items = read()
      .Screens?.find(({ Name }) => Name === SCREEN_NAME)
      ?.Items?.filter((item) => item.kind === 'ImageItem');
    const written = (list: readonly Item[]) => serializeDjson({ Screens: [{ Items: [...list] }] });

    expect(written(items ?? [])).toBe(written(images(read().Images ?? [])));
  });
});

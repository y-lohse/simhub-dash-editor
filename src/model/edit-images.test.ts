import { createHash } from 'node:crypto';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { DashboardPackage, JsonObject, JsonValue } from './dashboard';
import { readSimhubdash, type PackageFile } from './dashboard-files';
import {
  addImages,
  deleteImage,
  imageCopies,
  imageInFile,
  imageName,
  itemsForFile,
  listImages,
  renameImage,
  replaceImage,
  withImageCopies,
  withNeededImages,
  withoutUnusedCopies,
  type NewImage,
} from './edit-images';
import { writeDashboardFolder, writeSimhubdash } from './export-package';
import { updateItem } from './edit-dashboard';
import { readImageFile } from './image-file';
import { imageRefs } from './image-refs';
import { withSetting } from './item-settings';
import { parseDashboardFiles } from './parse-package';
import { parseDjson } from './parse-djson';
import { jpgHeaders, png, svg } from './test-fixtures/pictures';

const type = (name: string) =>
  `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${name}, SimHub.Plugins`;
const item = (kind: string, name: string, props: JsonObject = {}): JsonObject => ({
  $type: type(kind),
  Name: name,
  ...props,
});
const formula = (Expression: string, Interpreter = 0): JsonObject => ({
  Mode: 2,
  Formula: { Expression, Interpreter },
});

const RED = png(4, 2);
const BLUE = png(4, 2, { rgb: [0, 0, 255] });

function picture(name: string, bytes: Uint8Array): NewImage {
  const read = readImageFile(bytes);
  if (!read.ok) throw new Error(read.reason);
  return { name, bytes, image: read.image };
}

/** A dashboard file with its items on one screen and these images. */
function fileOf(name: string, items: JsonValue[], images: Record<string, Uint8Array> | null) {
  const Images = Object.entries(images ?? {}).map(([entry, bytes]) => ({
    Name: entry,
    Extension: '.png',
    Modified: false,
    Optimized: true,
    Width: 4,
    Height: 2,
    Length: bytes.length,
    MD5: 'x',
  }));
  const files: Record<string, Uint8Array> = {
    [`Dash/${name}.djson`]: strToU8(
      JSON.stringify({ Screens: [{ Name: 'Main', Items: items }], Images }),
    ),
  };
  if (images !== null) {
    files[`Dash/${name}.djson.ressources`] = zipSync(
      Object.fromEntries(Object.entries(images).map(([entry, bytes]) => [`${entry}.png`, bytes])),
    );
  }
  return files;
}

function open(files: Record<string, Uint8Array>): DashboardPackage {
  const read = readSimhubdash(zipSync(files));
  if (!read.ok) throw new Error(read.error.message);
  const parsed = parseDashboardFiles(read.files);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.dashboardPackage;
}

const entries = (dashboardPackage: DashboardPackage) =>
  listImages(dashboardPackage).map(({ name, files, ambiguous, uses }) => ({
    name,
    files,
    ambiguous,
    uses: uses.map((use) => use.place),
  }));

/** The descriptors and `.ressources` entry names of the exported file. */
function exportedImages(dashboardPackage: DashboardPackage, fileName: string) {
  const files = unzipSync(writeSimhubdash(dashboardPackage));
  const of = (path: string) => files[`${dashboardPackage.folderName}\\${path}`];
  const djson = parseDjson(of(fileName) ?? new Uint8Array(), fileName);
  if (!djson.ok) throw new Error(djson.error.message);
  const zip = of(`${fileName}.ressources`);
  return {
    Images: djson.value.Images,
    entries: zip === undefined ? null : Object.keys(unzipSync(zip)),
  };
}

describe('the descriptor of an added image', () => {
  const described = (name: string, bytes: Uint8Array) => {
    const empty = open(fileOf('Dash', [], null));
    const added = addImages(empty, 'Dash.djson', [picture(name, bytes)]).dashboardPackage;
    expect(added.main.images).toEqual([{ path: name, bytes }]);
    return added.main.dashboard.Images;
  };

  it('has SimHub’s keys in SimHub’s order, for a PNG at 72 and 96 dpi', () => {
    const at72 = png(64, 32, { perMetre: 2835 });
    const [descriptor] = described('arrow.png', at72) ?? [];
    expect(Object.keys(descriptor ?? {})).toEqual([
      'Name',
      'Extension',
      'Modified',
      'Optimized',
      'Width',
      'Height',
      'Length',
      'MD5',
    ]);
    // `fixtures/regression/`'s "arrow72".
    expect(descriptor).toMatchObject({
      Name: 'arrow',
      Extension: '.png',
      Width: 85,
      Height: 42,
      Length: at72.length,
    });
    expect(described('a.png', png(64, 32, { perMetre: 3780 }))?.[0]).toMatchObject({
      Width: 63,
      Height: 31,
    });
  });

  it('has the MD5 of the bytes, in lower case', () => {
    const committed = open(fileOf('Dash', [], null));
    const bytes = svg('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="6"/>');
    const added = addImages(committed, 'Dash.djson', [picture('logo.svg', bytes)]);
    expect(added.dashboardPackage.main.dashboard.Images?.[0]).toEqual({
      Name: 'logo',
      Extension: '.svg',
      Modified: false,
      Optimized: true,
      Width: 10,
      Height: 6,
      Length: bytes.length,
      MD5: createHash('md5').update(bytes).digest('hex'),
    });
  });

  it('is sized for a JPG by its density', () => {
    expect(described('photo.jpg', jpgHeaders(1331, 610, { jfif: [1, 94, 94] }))?.[0]).toMatchObject(
      { Name: 'photo', Extension: '.jpg', Width: 1359, Height: 622 },
    );
  });
});

describe('a name', () => {
  it('loses its extension and what cannot be in one', () => {
    expect(imageName('My <logo>: "v2"?.PNG')).toBe('My logo v2');
    expect(imageName('library:Leds\\Red.png')).toBe('libraryLedsRed');
    expect(imageName('._x. .jpeg')).toBe('x');
    expect(imageName('***.svg')).toBe('image');
    expect(imageName('con.png')).toBe('con image');
    expect(imageName('None.png')).toBe('None image');
  });

  it('is unique whatever the case, across the files', () => {
    const files = open({
      ...fileOf('Dash', [], null),
      ...fileOf('Widget', [], { Logo: RED }),
    });
    const added = addImages(files, 'Dash.djson', [
      picture('logo.png', BLUE),
      picture('LOGO.png', BLUE),
    ]);
    expect(added.names).toEqual(['logo 2', 'LOGO 3']);
  });
});

describe('the one list', () => {
  it('has one entry for the same name and bytes, two for other bytes, and none from SimHub', () => {
    const files = open({
      ...fileOf('Dash', [], { logo: RED, flag: RED, 'library:Red': RED }),
      ...fileOf('Widget', [], { logo: RED, flag: BLUE }),
    });
    expect(entries(files)).toEqual([
      { name: 'logo', files: ['Dash.djson', 'Widget.djson'], ambiguous: false, uses: [] },
      { name: 'flag', files: ['Dash.djson'], ambiguous: true, uses: [] },
      { name: 'flag', files: ['Widget.djson'], ambiguous: true, uses: [] },
    ]);
  });

  const everywhere = () =>
    open({
      'Dash/Dash.djson': strToU8(
        JSON.stringify({
          Variables: {
            DashboardVariables: [
              { VariableName: 'v', ValueExpression: { Expression: "if(1,'logo','x')" } },
            ],
          },
          Screens: [
            {
              Name: 'Main',
              Background: 'logo',
              Items: [
                item('ImageItem', 'picture', { Image: 'logo' }),
                item('LinearGaugeItem', 'gauge', { GaugeImage: 'logo', BackgroundImage: 'logo' }),
                item('EllipseItem', 'lamp', { EllipseBackgroundImage: 'logo' }),
                item('GroupItem', 'group', {
                  Childrens: [item('ButtonItem', 'button', { PressedImage: 'logo' })],
                }),
                item('ToggleImageItem', 'toggle', {
                  OnImage: 'logo',
                  Childrens: [item('DialGaugeItem', 'dial', { NeedleImage: 'logo' })],
                }),
                item('ImageItem', 'logo', { Bindings: { Image: formula("'LOGO'") } }),
                item('ImageItem', 'script', {
                  Bindings: { Image: formula('return "logo";', 1) },
                }),
                item('TextItem', 'text', { Text: 'logo', Bindings: { Text: formula("'logo'") } }),
              ],
            },
          ],
          Images: [{ Name: 'logo', Extension: '.png', Width: 4, Height: 2 }],
        }),
      ),
      'Dash/Dash.djson.ressources': zipSync({ 'logo.png': RED }),
    });

  it('counts every key, container and formula that names an image', () => {
    expect(entries(everywhere())[0]?.uses).toEqual([
      'Dash.djson › variable v',
      'Dash.djson › Main › Background',
      'Dash.djson › Main › “picture” › Image',
      'Dash.djson › Main › “gauge” › GaugeImage',
      'Dash.djson › Main › “gauge” › BackgroundImage',
      'Dash.djson › Main › “lamp” › EllipseBackgroundImage',
      'Dash.djson › Main › “group” › “button” › PressedImage',
      'Dash.djson › Main › “toggle” › OnImage',
      'Dash.djson › Main › “toggle” › “dial” › NeedleImage',
      'Dash.djson › Main › “logo” › Image formula',
      'Dash.djson › Main › “script” › Image formula',
    ]);
  });

  it('renames them all but the formulas, which it lists', () => {
    const renamed = renameImage(everywhere(), { fileName: 'Dash.djson', name: 'logo' }, 'mark');
    expect(renamed.name).toBe('mark');
    expect(renamed.formulas).toEqual([
      'Dash.djson › variable v',
      'Dash.djson › Main › “logo” › Image formula',
      'Dash.djson › Main › “script” › Image formula',
    ]);
    const refs = imageRefs(renamed.dashboardPackage);
    expect(refs.filter((ref) => !ref.formula).map((ref) => ref.name)).toEqual(
      Array.from({ length: 8 }, () => 'mark'),
    );
    expect(renamed.dashboardPackage.main.images?.map((each) => each.path)).toEqual(['mark.png']);
    // An item's name and a text are no names of images.
    const djson = strFromU8(
      writeDashboardFolder(renamed.dashboardPackage)[0]?.bytes ?? new Uint8Array(),
    );
    expect(djson).toContain('"Name":"logo"');
    expect(djson).toContain('"Text":"logo"');
  });

  it('takes the name from every setting when the image goes', () => {
    const deleted = deleteImage(everywhere(), { fileName: 'Dash.djson', name: 'logo' });
    expect(imageRefs(deleted).filter((ref) => !ref.formula)).toEqual([]);
    expect(deleted.main.dashboard.Images).toEqual([]);
    expect(deleted.main.images).toEqual([]);
    expect(deleted.main.dashboard.Screens?.[0]).not.toHaveProperty('Background');
  });
});

describe('copying into a widget', () => {
  const two = () =>
    open({
      ...fileOf('Dash', [], { logo: RED }),
      ...fileOf('Widget', [item('ImageItem', 'picture')], null),
    });
  const named = (dashboardPackage: DashboardPackage, name: string) =>
    updateItem(dashboardPackage, 'Widget.djson', 0, '0', (current) =>
      withSetting(current, 'Image', name),
    );
  const logo = { fileName: 'Dash.djson', name: 'logo' };

  it('copies the image where it is used, sharing its bytes', () => {
    const before = two();
    const after = withNeededImages(before, named(before, 'logo'));
    expect(JSON.stringify(after.widgets[0]?.dashboard.Images)).toBe(
      JSON.stringify(after.main.dashboard.Images),
    );
    expect(after.widgets[0]?.images?.[0]?.bytes).toBe(after.main.images?.[0]?.bytes);
    expect(entries(after)).toEqual([
      {
        name: 'logo',
        files: ['Dash.djson', 'Widget.djson'],
        ambiguous: false,
        uses: ['Widget.djson › Main › “picture” › Image'],
      },
    ]);
    expect(exportedImages(after, 'Widget.djson').entries).toEqual(['logo.png']);
  });

  it('leaves the copy out of an export once nothing uses it, but keeps it in the editor', () => {
    const before = two();
    const used = withNeededImages(before, named(before, 'logo'));
    const unused = named(used, 'None');
    expect(unused.widgets[0]?.images).toHaveLength(1);
    expect(writeDashboardFolder(unused).map((file) => file.path)).toContain(
      'Widget.djson.ressources',
    );
    // As the widget was: no `.ressources`.
    expect(exportedImages(unused, 'Widget.djson')).toEqual({ Images: [], entries: null });
    expect(exportedImages(unused, 'Dash.djson').entries).toEqual(['logo.png']);
  });

  it('knows its copies again after the browser’s storage', () => {
    const before = two();
    const used = withNeededImages(before, named(before, 'logo'));
    const restored = open(
      Object.fromEntries(
        writeDashboardFolder(named(used, 'None')).map((file: PackageFile) => [
          `Dash/${file.path}`,
          file.bytes,
        ]),
      ),
    );
    expect(imageCopies(restored)).toEqual([]);
    expect(
      exportedImages(withImageCopies(restored, imageCopies(used)), 'Widget.djson').entries,
    ).toBeNull();
  });

  it('never leaves out an image the files had, used or not', () => {
    const files = open({
      ...fileOf('Dash', [], { logo: RED }),
      ...fileOf('Widget', [], { logo: RED, spare: BLUE }),
    });
    expect(withoutUnusedCopies(files)).toBe(files);
    expect(exportedImages(files, 'Widget.djson').entries).toEqual(['logo.png', 'spare.png']);
  });

  it('copies under a numbered name when the file has another image of that name', () => {
    const files = open({
      ...fileOf('Dash', [], { logo: RED }),
      ...fileOf('Widget', [], { logo: BLUE }),
    });
    const copied = imageInFile(files, 'Widget.djson', logo);
    expect(copied.name).toBe('logo 2');
    expect(copied.dashboardPackage.widgets[0]?.images?.map((each) => each.path)).toEqual([
      'logo.png',
      'logo 2.png',
    ]);
    // Asked again, the copy is there.
    const again = imageInFile(copied.dashboardPackage, 'Widget.djson', logo);
    expect(again).toEqual({ dashboardPackage: copied.dashboardPackage, name: 'logo 2' });
  });

  it('takes the images of copied items along, renaming them where the name is taken', () => {
    const files = open({
      ...fileOf('Dash', [item('ImageItem', 'picture', { Image: 'logo' })], { logo: RED }),
      ...fileOf('Widget', [], { logo: BLUE }),
    });
    const items = files.main.dashboard.Screens?.[0]?.Items ?? [];
    const carried = itemsForFile(files, 'Dash.djson', 'Widget.djson', items);
    expect(carried.items[0]?.props).toMatchObject({ Image: 'logo 2' });
    expect(carried.dashboardPackage.widgets[0]?.images?.[1]?.bytes).toBe(
      files.main.images?.[0]?.bytes,
    );
    expect(itemsForFile(files, 'Dash.djson', 'Dash.djson', items).dashboardPackage).toBe(files);
  });

  it('copies what a formula comes to name, into the widget a value is passed to', () => {
    const files = open({
      ...fileOf('Dash', [item('WidgetItem', 'w', { FileName: 'Widget.djson' })], { logo: RED }),
      ...fileOf('Widget', [], null),
    });
    const passing = updateItem(files, 'Dash.djson', 0, '0', (current) =>
      current.kind !== 'WidgetItem'
        ? current
        : {
            ...current,
            props: {
              ...current.props,
              Variables: {
                DashboardVariables: [
                  { VariableName: 'v', ValueExpression: { Expression: "'logo'" } },
                ],
              },
            },
          },
    );
    expect(withNeededImages(files, passing).widgets[0]?.images?.[0]?.path).toBe('logo.png');
  });
});

describe('the same name with different bytes', () => {
  const files = () =>
    open({
      ...fileOf('Dash', [item('ImageItem', 'a', { Image: 'logo' })], { logo: RED }),
      ...fileOf('Widget', [item('ImageItem', 'b', { Image: 'logo' })], { logo: BLUE }),
    });
  const widgets = { fileName: 'Widget.djson', name: 'logo' };

  it('stays two entries, each with the uses of its file', () => {
    expect(entries(files()).map(({ files: held, uses }) => [held, uses])).toEqual([
      [['Dash.djson'], ['Dash.djson › Main › “a” › Image']],
      [['Widget.djson'], ['Widget.djson › Main › “b” › Image']],
    ]);
  });

  it('renames and deletes one without the other', () => {
    const renamed = renameImage(files(), widgets, 'mark').dashboardPackage;
    expect(imageRefs(renamed).map(({ file, name }) => [file, name])).toEqual([
      ['Dash.djson', 'logo'],
      ['Widget.djson', 'mark'],
    ]);
    const deleted = deleteImage(files(), widgets);
    expect(imageRefs(deleted).map(({ file }) => file)).toEqual(['Dash.djson']);
    expect(deleted.main.images).toHaveLength(1);
  });

  it('numbers a new name that another entry has', () => {
    expect(renameImage(files(), widgets, 'LOGO').name).toBe('LOGO 2');
  });
});

describe('replacing', () => {
  const sized = () =>
    open(
      fileOf(
        'Dash',
        [
          item('ImageItem', 'auto', {
            Image: 'logo',
            AutoSize: true,
            AutoSizeScale: 2,
            Width: 8,
            Height: 4,
          }),
          item('ImageItem', 'drawn', { Image: 'logo', AutoSize: false, Width: 8, Height: 4 }),
          item('ButtonItem', 'button', { Image: 'logo', AutoSize: true, Width: 4, Height: 2 }),
        ],
        { logo: RED },
      ),
    );
  const replaced = (bytes: Uint8Array) => {
    const { image } = picture('other', bytes);
    return replaceImage(sized(), { fileName: 'Dash.djson', name: 'logo' }, bytes, image);
  };
  const boxes = (dashboardPackage: DashboardPackage) =>
    dashboardPackage.main.dashboard.Screens?.[0]?.Items?.map((each) => [
      'Width' in each.props ? each.props.Width : null,
      'Height' in each.props ? each.props.Height : null,
    ]);

  it('keeps the name and sizes the automatic items anew', () => {
    const wide = png(10, 6);
    const after = replaced(wide);
    expect(after.main.dashboard.Images?.[0]).toMatchObject({
      Name: 'logo',
      Width: 10,
      Height: 6,
      Length: wide.length,
    });
    expect(after.main.images).toEqual([{ path: 'logo.png', bytes: wide }]);
    expect(boxes(after)).toEqual([
      [20, 12],
      [8, 4],
      [10, 6],
    ]);
  });

  it('takes the new file’s extension', () => {
    const vector = svg('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="2"/>');
    const after = replaced(vector);
    expect(after.main.dashboard.Images?.[0]).toMatchObject({ Name: 'logo', Extension: '.svg' });
    expect(after.main.images).toEqual([{ path: 'logo.svg', bytes: vector }]);
    expect(boxes(after)?.[0]).toEqual([8, 4]);
  });

  it('changes nothing for the same bytes', () => {
    const before = sized();
    const { image } = picture('logo', RED);
    expect(replaceImage(before, { fileName: 'Dash.djson', name: 'logo' }, RED, image)).toBe(before);
  });
});

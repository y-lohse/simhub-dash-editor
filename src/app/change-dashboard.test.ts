import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { itemAtPath } from '../model/containers';
import { deleteItems, duplicateItems } from '../model/copy-items';
import type { DashboardPackage } from '../model/dashboard';
import { renameScreen, renameItem, updateItem } from '../model/edit-dashboard';
import { changeFonts } from '../model/edit-fonts';
import { withFormula } from '../model/edit-formula';
import { addImages, renameImage } from '../model/edit-images';
import { addScreen, deleteScreen, duplicateScreen, moveScreen } from '../model/edit-screens';
import {
  addVariable,
  deleteVariable,
  moveVariable,
  setVariableExpression,
  setVariableFlag,
} from '../model/edit-variables';
import { addWidget, renameWidget } from '../model/edit-widgets';
import { writeDashboardFolder } from '../model/export-package';
import { setItemLocks } from '../model/item-lock';
import { withSetting } from '../model/item-settings';
import { newDashboard } from '../model/new-dashboard';
import { addItem, newItem, NEW_ITEMS } from '../model/new-items';
import { orderItems } from '../model/order-items';
import { readPicture } from '../model/read-picture';
import { renameVariable } from '../model/rename-variable';
import { png } from '../model/test-fixtures/pictures';
import { outlinesAndExtents } from '../renderer/item-outlines';
import { arrange, withShifts } from './align-items';
import { changeDashboard, applyChanges, type ChangeOptions } from './change-dashboard';
import { takeEditorFile, withEditorFile, type LoadedDashboard } from './editor-file';
import { isBindable } from './formula-target';
import { grouped, ungrouped } from './grouping';
import { newGuide, screenIdentities, withGuide, toStoredGuides } from './guides';
import { SETTINGS } from './setting-table';

const base = { width: 800, height: 480 };
const create = { op: 'create', name: 'Dash', ...base };
const fileName = 'Dash.djson';
const on = { fileName, screenIndex: 0 };
const text = { op: 'addItem', kind: 'TextItem' };
const set = { op: 'set', item: '0' };
function ok(result: ReturnType<typeof changeDashboard>) {
  if ('error' in result) throw new Error(result.error);
  return result;
}
const start = () => ok(changeDashboard(null, create));
function run(current: LoadedDashboard, changes: unknown[], options: ChangeOptions = {}) {
  return ok(applyChanges(current, changes, options));
}
function parity(actual: LoadedDashboard, expected: DashboardPackage) {
  expect(writeDashboardFolder(actual.dashboardPackage)).toEqual(writeDashboardFolder(expected));
}
function at(current: LoadedDashboard, path = '0') {
  const item = itemAtPath(current.dashboardPackage.main.dashboard.Screens?.[0]?.Items ?? [], path);
  if (!item) throw new Error(`Missing item ${path}`);
  return item;
}
function withWidget() {
  const current = start();
  return {
    ...current,
    dashboardPackage: addWidget(current.dashboardPackage, {
      ...base,
      name: 'Dial',
      dashboardId: crypto.randomUUID(),
      screenId: crypto.randomUUID(),
    }),
  };
}

describe('dashboard changes', () => {
  it('creates and edits screens with the editor metadata and ordering', () => {
    const made = start();
    const dashboard = made.dashboardPackage.main.dashboard;
    parity(
      made,
      newDashboard({
        ...create,
        dashboardId: dashboard.Id ?? '',
        screenId: dashboard.Screens?.[0]?.ScreenId ?? '',
      }),
    );
    const added = run(made, [{ op: 'addScreen' }]);
    const id = added.dashboardPackage.main.dashboard.Screens?.[1]?.ScreenId ?? '';
    const expected = addScreen(made.dashboardPackage, fileName, id).dashboardPackage;
    parity(added, expected);
    const copy = run(added, [{ op: 'duplicateScreen', screen: 'Main' }]);
    const copied = duplicateScreen(
      expected,
      fileName,
      0,
      copy.dashboardPackage.main.dashboard.Screens?.[1]?.ScreenId ?? '',
    ).dashboardPackage;
    parity(copy, copied);
    const moved = run(copy, [
      { op: 'renameScreen', screen: 1, name: 'Pits' },
      { op: 'moveScreen', screen: 'Pits', to: 0 },
      { op: 'deleteScreen', screen: 2 },
    ]);
    parity(
      moved,
      deleteScreen(
        moveScreen(renameScreen(copied, fileName, 1, 'Pits'), fileName, 1, 0).dashboardPackage,
        fileName,
        2,
      ).dashboardPackage,
    );
  });
  it('copies independent guides and preserves unknown data through widget rename and screen edits', () => {
    const current = withWidget();
    const widget = 'Dial.djson';
    const guides = withGuide(
      current.guides,
      screenIdentities(current.dashboardPackage, widget)[0] ?? '',
      newGuide('x', 42),
    );
    const loaded = takeEditorFile(
      withEditorFile(current.dashboardPackage, guides, { guides: [], others: { extra: 7 } }),
      [],
    );
    const renamed = run(loaded, [{ op: 'renameWidget', widget, name: 'Speed' }]);
    parity(renamed, renameWidget(current.dashboardPackage, widget, 'Speed').dashboardPackage);
    const copy = run(renamed, [{ op: 'duplicateScreen', widget: 'Speed.djson' }]);
    expect(Object.values(copy.guides)[0]?.[0]?.id).not.toBe(Object.values(copy.guides)[1]?.[0]?.id);
    const after = run(copy, [
      { op: 'moveScreen', widget: 'Speed.djson', screen: 1, to: 0 },
      { op: 'deleteScreen', widget: 'Speed.djson', screen: 1 },
    ]);
    const reopened = takeEditorFile(
      withEditorFile(after.dashboardPackage, after.guides, after.keptData),
      [],
    );
    expect(reopened.keptData?.others).toEqual({ extra: 7 });
    expect(toStoredGuides(reopened.dashboardPackage, reopened.guides)).toEqual([
      {
        fileName: 'Speed.djson',
        screen: copy.dashboardPackage.widgets[0]?.dashboard.Screens?.[1]?.ScreenId,
        guides: [{ axis: 'x', at: 42 }],
      },
    ]);
  });
  it('uses editor defaults, settings, formulas, and structural edits in sequence', () => {
    const current = start();
    const added = run(current, [text, text]);
    const insert = (pkg: DashboardPackage, name: string) =>
      addItem(
        pkg,
        { ...on, container: '' },
        newItem('TextItem', name, { left: 0, top: 0, width: 200, height: 70 }, false),
      ).dashboardPackage;
    const expected = insert(insert(current.dashboardPackage, 'Text 1'), 'Text 2');
    parity(added, expected);
    const edited = run(added, [
      { ...set, setting: 'TextPadding.PaddingLeft', value: 8 },
      { ...set, setting: 'BorderStyle.BorderColor', formula: "'red'" },
      { op: 'renameItem', item: 'Text 1', name: 'Speed' },
    ]);
    const first = updateItem(expected, fileName, 0, '0', (item) =>
      withFormula(
        withSetting(item, 'TextPadding.PaddingLeft', 8),
        'BorderStyle.BorderColor',
        "'red'",
      ),
    );
    parity(edited, renameItem(first, fileName, 0, '0', 'Speed'));
    const copy = run(edited, [{ op: 'duplicateItems', items: ['Speed'] }]);
    parity(copy, duplicateItems(edited.dashboardPackage, on, ['0']).dashboardPackage);
    const order = run(copy, [{ op: 'order', items: ['0'], order: 'front' }]);
    parity(order, orderItems(copy.dashboardPackage, on, ['0'], 'front'));
    parity(
      run(order, [{ op: 'deleteItems', items: ['Speed'] }]),
      deleteItems(order.dashboardPackage, on, ['2']),
    );
  });
  it('adds every kind and uses the panel binding table for every setting', () => {
    for (const kind of [...Object.keys(NEW_ITEMS), 'Layer', 'GroupItem']) {
      const current = run(start(), [{ op: 'addItem', kind }]);
      const item = at(current);
      expect(item.kind).toBe(kind);
      for (const setting of SETTINGS.filter((s) => s.kinds.includes(item.kind))) {
        const change = { ...set, setting: setting.key, formula: '1' };
        const result = changeDashboard(current, change);
        if (isBindable(item.kind, setting.key)) {
          const expected = updateItem(current.dashboardPackage, fileName, 0, '0', (item) =>
            withFormula(item, setting.key, '1'),
          );
          parity(ok(result), expected);
        } else expect('error' in result && result.error).toContain('cannot take');
      }
    }
  });
  it('uses written outlines for alignment, distribution, grouping and ungrouping', () => {
    const current = run(
      start(),
      [0, 50, 300].map((left, i) => ({ ...text, left, top: i * 20, width: 20, height: 30 })),
    );
    function shown({ dashboardPackage }: LoadedDashboard) {
      const screen = dashboardPackage.main.dashboard.Screens?.[0] ?? {};
      return {
        items: screen.Items ?? [],
        screen: on,
        base,
        current: true,
        ...outlinesAndExtents(base, screen, {
          images: new Map(),
          widgets: new Map(),
          widgetScreens: new Map(),
          layerCopies: new Map(),
        }),
      };
    }
    const items = ['0', '1', '2'];
    const drawing = shown(current);
    for (const by of ['top', 'horizontally'] as const) {
      const arranging = { ...drawing, drawn: drawing.items, paths: items, live: false };
      const result = arrange(arranging, by);
      if ('refusal' in result) throw new Error(result.refusal);
      const changed = run(current, [
        by === 'top'
          ? { op: 'align', alignment: by, items }
          : { op: 'distribute', direction: by, items },
      ]);
      parity(changed, withShifts(current.dashboardPackage, on, arranging, result.moves));
      expect(at(changed, '1').props).toMatchObject(by === 'top' ? { Top: 0 } : { Left: 150 });
    }
    const wrapped = run(current, [{ op: 'group', items }]);
    parity(
      wrapped,
      grouped(current.dashboardPackage, 'GroupItem', drawing, items).added?.dashboardPackage ??
        current.dashboardPackage,
    );
    const freed = run(wrapped, [{ op: 'ungroup', items: ['0'] }]);
    parity(
      freed,
      ungrouped(wrapped.dashboardPackage, shown(wrapped), ['0']).added?.dashboardPackage ??
        wrapped.dashboardPackage,
    );
  });
  it('updates variables by identity, including reads when renamed', () => {
    const current = start();
    const first = addVariable(current.dashboardPackage, fileName);
    const second = addVariable(first.dashboardPackage, fileName);
    const given = setVariableExpression(
      second.dashboardPackage,
      fileName,
      second.identity,
      '[variable.Variable1]',
    );
    const named = renameVariable(given, fileName, first.identity, 'Speed').dashboardPackage;
    const expected = setVariableFlag(
      setVariableExpression(named, fileName, first.identity, '[SpeedKmh]'),
      fileName,
      first.identity,
      'EvaluateOnlyOnce',
      true,
    );
    const changed = run(current, [
      { op: 'addVariable' },
      { op: 'addVariable', formula: '[variable.Variable1]' },
      {
        op: 'changeVariable',
        variable: 'Variable1',
        name: 'Speed',
        formula: '[SpeedKmh]',
        flags: { EvaluateOnlyOnce: true },
      },
    ]);
    parity(changed, expected);
    parity(
      run(changed, [
        { op: 'moveVariable', variable: 'Speed', to: 1 },
        { op: 'deleteVariable', variable: 0 },
      ]),
      deleteVariable(
        moveVariable(expected, fileName, first.identity, 1),
        fileName,
        second.identity,
      ),
    );
  });
});

describe('resources and special settings', () => {
  it('adds a local font and defaults text to the first offered family', () => {
    const bytes = new Uint8Array(
      readFileSync(new URL('../model/test-fixtures/TurretRoad-Regular.ttf', import.meta.url)),
    );
    const file = 'my font.ttf';
    const current = start();
    const added = run(current, [{ op: 'addFont', file }], { resources: new Map([[file, bytes]]) });
    parity(
      added,
      changeFonts(current.dashboardPackage, {
        remove: [],
        add: [{ path: file, bytes }],
        licence: null,
      }),
    );
    expect(at(run(added, [text])).props).toMatchObject({ Font: 'Turret Road' });
  });
  it('adds, sizes and renames a picture, rewriting only picture and variable literals', () => {
    const current = withWidget();
    const bytes = png(5, 4);
    const file = 'pics/flag.png';
    const options = { resources: new Map([[file, bytes]]) };
    const added = run(current, [{ op: 'addPicture', file }], options);
    const read = readPicture('flag.png', bytes);
    if ('error' in read) throw new Error(read.error);
    const expected = addImages(current.dashboardPackage, fileName, [read.picture]).dashboardPackage;
    parity(added, expected);
    const rename = { op: 'renamePicture', picture: 'flag', name: "driver's" };
    parity(
      run(added, [rename]),
      renameImage(expected, { fileName, name: 'flag' }, rename.name).dashboardPackage,
    );
    const widget = 'Dial.djson';
    const before = run(added, [
      { op: 'addItem', kind: 'ImageItem' },
      { ...set, setting: 'AutoSize', value: true },
      { ...set, setting: 'Image', value: 'flag' },
      text,
      { ...set, item: '1', setting: 'Text', formula: "'flag'" },
      { op: 'addVariable', formula: "'flag'" },
      { op: 'addItem', kind: 'ImageItem', widget },
      { ...set, widget, setting: 'Image', formula: "if(true, 'flag', 'flagship')" },
    ]);
    expect(before.dashboardPackage.widgets[0]?.images?.[0]?.bytes).toBe(bytes);
    const after = run(before, [rename]);
    expect(at(after).props).toMatchObject({ Image: "driver's", Width: 5, Height: 4 });
    expect(at(after, '1').props).toMatchObject({
      Bindings: { Text: { props: { Formula: { Expression: "'flag'" } } } },
    });
    expect(
      after.dashboardPackage.main.dashboard.Variables?.DashboardVariables?.[0]?.ValueExpression
        ?.Expression,
    ).toBe("'driver\\'s'");
    expect(
      after.dashboardPackage.widgets[0]?.dashboard.Screens?.[0]?.Items?.[0]?.props,
    ).toMatchObject({
      Bindings: {
        Image: { props: { Formula: { Expression: "if(true, 'driver\\'s', 'flagship')" } } },
      },
    });
    expect(after.dashboardPackage.widgets[0]?.images?.[0]?.path).toBe("driver's.png");
    expect(at(before).props).toMatchObject({ Image: 'flag' });
  });
  it('sets enum, text, colour, button, gradient and widget controls', () => {
    const widget = 'Dial.djson';
    const result = run(withWidget(), [
      text,
      { ...set, setting: 'Text', value: 'a\nb' },
      { ...set, setting: 'TextColor', value: '#aa0011' },
      { ...set, setting: 'FontWeight', value: 'Bold' },
      { ...set, setting: 'HorizontalAlignment', value: 1 },
      { ...set, setting: 'Text', formula: '[Gear]', format: '0' },
      { ...set, setting: 'TextColor', formula: '[Rpms]', scale: { EndColorValue: 8000 } },
      { op: 'addItem', kind: 'ButtonItem' },
      { ...set, item: '1', setting: 'SimulatedKeyV2', value: { KeyCode: 65, Ctrl: true } },
      { op: 'addItem', kind: 'GradientItem' },
      {
        ...set,
        item: '2',
        setting: 'Color',
        value: {
          direction: 'Top to bottom',
          stops: [
            { color: '112233', offset: 0 },
            { color: 'abcdef', offset: 1 },
          ],
        },
      },
      { op: 'addVariable', widget, name: 'Speed' },
      { op: 'addItem', kind: 'WidgetItem' },
      { ...set, item: '3', setting: 'FileName', value: widget },
      { ...set, item: '3', setting: 'Variables.Speed', formula: '[SpeedKmh]' },
    ]);
    expect(at(result).props).toMatchObject({
      Text: 'a\r\nb',
      TextColor: '#FFAA0011',
      FontWeight: 'Bold',
      HorizontalAlignment: 1,
      Bindings: {
        Text: { props: { FormatString: '0' } },
        TextColor: { props: { Mode: 4, EndColorValue: 8000 } },
      },
    });
    expect(at(result, '1').props).toMatchObject({
      SimulateKey: true,
      SimulatedKeyV2: { Ctrl: true, KeyCode: 65 },
    });
    expect(at(result, '2').props).toMatchObject({
      Color: {
        LinearGradientBrush: {
          '@StartPoint': '0.5,0',
          'LinearGradientBrush.GradientStops': {
            GradientStop: [{ '@Color': '#FF112233' }, { '@Color': '#FFABCDEF' }],
          },
        },
      },
    });
    expect(at(result, '3').props).toMatchObject({
      Variables: {
        DashboardVariables: [
          { VariableName: 'Speed', ValueExpression: { Expression: '[SpeedKmh]' } },
        ],
      },
    });
    expect(at(run(result, [{ ...set, setting: 'Text', formula: null }])).props).not.toHaveProperty(
      'Bindings.Text',
    );
  });
});

describe('refusals', () => {
  const current = run(start(), [text, { ...text, name: 'Text 1' }]);
  function refuses(
    change: unknown,
    reason: RegExp,
    source: LoadedDashboard | null = current,
    options: ChangeOptions = {},
  ) {
    const result = changeDashboard(source, change, options);
    expect('error' in result && result.error).toMatch(reason);
  }
  it('rejects unknown fields, selectors and invalid operations without throwing', () => {
    refuses({ ...create, name: '../Dash' }, /name/i, null);
    refuses({ ...create, width: 0 }, /width/i, null);
    refuses(create, /existing/);
    refuses({ op: 'deleteScreen' }, /last screen/);
    refuses({ op: 'renameScreen', screen: 2, name: 'Pit' }, /index/);
    refuses({ op: 'addItem', kind: 'constructor' }, /kind/);
    refuses({ ...set, item: 'Text 1', setting: 'Visible', value: false }, /0, 1/);
    refuses({ ...set, setting: 'Text', value: 'a', extra: 0 }, /Unexpected/);
    refuses({ op: 'deleteItems', items: ['0', '0'] }, /Repeated/);
    refuses({ op: 'distribute', direction: 'vertically', items: ['0', '1'] }, /three/);
    refuses({ op: 'addVariable', name: 'broken]' }, /name/);
    refuses(
      { op: 'addVariable', name: 'test' },
      /already/,
      run(current, [{ op: 'addVariable', name: 'Test' }]),
    );
    refuses({ op: 'deleteVariable', variable: 'missing' }, /No variable/);
    refuses({ op: 'moveScreen', to: 1 }, /index/);
    refuses({ op: 'addPicture', file: 'missing' }, /Missing resource/);
    const resources = new Map([['bad', new Uint8Array()]]);
    refuses({ op: 'addPicture', file: 'bad' }, /empty/, current, { resources });
    refuses({ op: 'addFont', file: 'bad' }, /TrueType/, current, { resources });
    const repeated = run(current, [{ op: 'addScreen', name: 'Main' }]);
    refuses({ op: 'deleteScreen', screen: 'Main' }, /Ambiguous.*0, 1/, repeated);
  });
  it('only relaxes formula errors, never invalid values, unknown keys or nonbindable targets', () => {
    const options = { allowErrors: true };
    for (const change of [
      { ...set, setting: 'Text', formula: '1+' },
      { op: 'addVariable', formula: 'notAFunction(1)' },
    ]) {
      refuses(change, /Formula error/);
      ok(changeDashboard(current, change, options));
    }
    refuses({ ...set, setting: 'FontSze', value: 12 }, /Did you mean FontSize/, current, options);
    refuses({ ...set, setting: 'FontWeight', formula: '1' }, /cannot take/, current, options);
    for (const [setting, value] of [
      ['Visible', 1],
      ['Opacity', 101],
      ['FontSize', 0],
      ['Width', '30'],
      ['TextPadding.PaddingTop', 0.1],
      ['TextColor', 'red'],
      ['FontWeight', 'loud'],
      ['HorizontalAlignment', 9],
      ['Text', false],
    ]) {
      refuses({ ...set, setting, value }, /expected/i, current, options);
    }
  });
  it('warns for each coordinate still controlled by a formula after moving', () => {
    const result = run(current, [
      { ...set, item: '0', setting: 'Left', formula: '10' },
      { ...set, item: '0', setting: 'Top', formula: '20' },
      { op: 'move', item: '0', left: 30, top: 40 },
    ]);
    expect(result.warnings).toEqual([
      expect.stringMatching(/Left.*formula/),
      expect.stringMatching(/Top.*formula/),
    ]);
  });
  it('honours locks on destructive and positional edits but not on reordering', () => {
    const locked = {
      ...current,
      dashboardPackage: setItemLocks(current.dashboardPackage, fileName, 0, ['0'], true),
    };
    for (const op of ['deleteItems', 'group'])
      refuses({ op, items: ['0', '1'] }, /locked/i, locked);
    const move = { op: 'move', item: '0', left: 47, top: 81 };
    refuses(move, /lock/i, locked);
    expect(at(run(current, [move])).props).toMatchObject({ Left: 47, Top: 81 });
    refuses({ ...move, top: false }, /Top/i, current);
    refuses({ op: 'align', alignment: 'right', items: ['0'] }, /lock/i, locked);
    ok(changeDashboard(locked, { op: 'order', items: ['0'], order: 'front' }));
  });
  it('returns only the indexed refusal for a failed batch, keeping the input intact', () => {
    const before = writeDashboardFolder(current.dashboardPackage);
    const result = applyChanges(current, [
      { op: 'addScreen' },
      { op: 'deleteItems', items: ['0'] },
      { ...set, setting: 'Width', value: -1 },
    ]);
    expect('error' in result && result.error).toMatch(/^Change 3: Width/);
    expect(writeDashboardFolder(current.dashboardPackage)).toEqual(before);
    expect(at(ok(applyChanges(null, [create, text]))).kind).toBe('TextItem');
  });
});

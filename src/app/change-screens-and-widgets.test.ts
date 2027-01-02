import { describe, expect, it } from 'vitest';
import { double } from '../formula/values';
import { computeDashboardFrame } from '../live/compute-frame';
import { createLiveState } from '../live/live-state';
import type { GameState } from '../live/screen-choice';
import { itemsWithPaths, SCREEN } from '../model/containers';
import type { DashboardFile, DashboardPackage, Screen } from '../model/dashboard';
import { setDashboardSetting } from '../model/dashboard-settings';
import { addWidget, deleteWidget } from '../model/edit-widgets';
import { writeDashboardFolder } from '../model/export-package';
import { setItemLocks } from '../model/item-lock';
import { MAX_DASHBOARD_SIZE } from '../model/new-dashboard';
import {
  setAllowOverlays,
  setAttachedLayer,
  setScreenBackgroundColor,
  setScreenBackgroundImage,
  setScreenExpression,
  setScreenKind,
  setScreenLimit,
  setScreenRole,
} from '../model/screen-settings';
import { png } from '../model/test-fixtures/pictures';
import { applyChanges, changeDashboard, type ChangeOptions } from './change-dashboard';
import type { LoadedDashboard } from './editor-file';
import { guidesOf, newGuide, screenIdentities, withGuide } from './guides';

const main = 'Dash.djson';
const dial = 'Dial.djson';
const create = { op: 'create', name: 'Dash', width: 800, height: 480 };
const newDial = { op: 'addWidget', name: 'Dial', width: 200, height: 100 };
const flag = { op: 'addPicture', file: 'flag.png' };
const resources = new Map([['flag.png', png(5, 4)]]);

function ok(result: ReturnType<typeof changeDashboard>) {
  if ('error' in result) throw new Error(result.error);
  return result;
}
const run = (current: LoadedDashboard | null, changes: unknown[], options: ChangeOptions = {}) =>
  ok(applyChanges(current, changes, { resources, ...options }));
function refusal(current: LoadedDashboard, change: unknown, options: ChangeOptions = {}) {
  const result = changeDashboard(current, change, options);
  return 'error' in result ? result.error : 'accepted';
}
function parity(actual: LoadedDashboard, expected: DashboardPackage) {
  expect(writeDashboardFolder(actual.dashboardPackage)).toEqual(writeDashboardFolder(expected));
}
const screensOf = (current: LoadedDashboard): Screen[] =>
  current.dashboardPackage.main.dashboard.Screens ?? [];
function widgetOf(current: LoadedDashboard, fileName = dial): DashboardFile {
  const file = current.dashboardPackage.widgets.find((each) => each.fileName === fileName);
  if (!file) throw new Error(`No ${fileName}`);
  return file;
}
const setScreen = (screen: string, setting: string, value: unknown) => ({
  op: 'setScreen',
  screen,
  setting,
  value,
});
const trigger = (formula: unknown) => ({
  op: 'setScreen',
  screen: 'Alert',
  setting: 'OverlayTriggerExpression',
  formula,
});

/** Main, Pits, Back and Alert, the last one an overlay. */
const four = run(null, [
  create,
  { op: 'addScreen', name: 'Pits' },
  { op: 'addScreen', name: 'Back' },
  { op: 'addScreen', name: 'Alert' },
  setScreen('Alert', 'Kind', 'overlay'),
  flag,
]);

describe('setScreen', () => {
  it('writes what the editor writes for each setting, on the chosen screen only', () => {
    const pkg = four.dashboardPackage;
    const cases: [unknown, DashboardPackage][] = [
      [
        setScreen('Pits', 'InGameScreen', false),
        setScreenRole(pkg, main, 1, 'InGameScreen', false),
      ],
      [setScreen('Pits', 'PitScreen', false), setScreenRole(pkg, main, 1, 'PitScreen', false)],
      [setScreen('Pits', 'IdleScreen', false), setScreenRole(pkg, main, 1, 'IdleScreen', false)],
      [
        setScreen('Back', 'Kind', 'background'),
        setScreenKind(pkg, main, 2, 'background').dashboardPackage,
      ],
      [setScreen('Pits', 'AllowOverlays', false), setAllowOverlays(pkg, main, 1, false)],
      [
        setScreen('Pits', 'BackgroundColor', '112233'),
        setScreenBackgroundColor(pkg, main, 1, '#FF112233'),
      ],
      [setScreen('Pits', 'Background', 'flag'), setScreenBackgroundImage(pkg, main, 1, 'flag')],
      [setScreen('Pits', 'RenderingSkip', 2), setScreenLimit(pkg, main, 1, 'RenderingSkip', 2)],
      [
        setScreen('Pits', 'MinimumRefreshIntervalMS', 1.5),
        setScreenLimit(pkg, main, 1, 'MinimumRefreshIntervalMS', 1.5),
      ],
      [
        setScreen('Alert', 'OverlayMinDuration', 2),
        setScreenLimit(pkg, main, 3, 'OverlayMinDuration', 2),
      ],
      [
        setScreen('Alert', 'OverlayMaxDuration', 9),
        setScreenLimit(pkg, main, 3, 'OverlayMaxDuration', 9),
      ],
      [
        trigger('[Fuel] < 5'),
        setScreenExpression(pkg, main, 3, 'OverlayTriggerExpression', '[Fuel] < 5'),
      ],
      [
        { op: 'setScreen', screen: 1, setting: 'ScreenEnabledExpression', formula: '[Gear] = 1' },
        setScreenExpression(pkg, main, 1, 'ScreenEnabledExpression', '[Gear] = 1'),
      ],
    ];
    for (const [change, expected] of cases) {
      const changed = run(four, [change]);
      expect(expected, JSON.stringify(change)).not.toBe(pkg);
      parity(changed, expected);
      expect(changed.warnings, JSON.stringify(change)).toEqual([]);
    }
  });

  it('attaches a layer screen by name or index, and null detaches it', () => {
    const layered = run(four, [setScreen('Back', 'Kind', 'background')]);
    const expected = setAttachedLayer(layered.dashboardPackage, main, 0, 'background', 2, 'unused');
    for (const wanted of ['Back', 2]) {
      const attached = run(layered, [setScreen('Main', 'BackgroundScreen', wanted)]);
      parity(attached, expected);
      parity(
        run(attached, [setScreen('Main', 'BackgroundScreen', null)]),
        layered.dashboardPackage,
      );
    }
    expect(refusal(four, setScreen('Main', 'BackgroundScreen', 'Back'))).toMatch(
      /not a background screen.*Kind/,
    );
    expect(refusal(layered, setScreen('Main', 'ForegroundScreen', 'Back'))).toMatch(
      /not a foreground screen/,
    );
    expect(refusal(layered, setScreen('Main', 'BackgroundScreen', 'None'))).toMatch(/null/);
  });

  it('detaches a screen whose kind changes, and says from which', () => {
    const attached = run(four, [
      setScreen('Back', 'Kind', 'background'),
      setScreen('Main', 'BackgroundScreen', 'Back'),
      setScreen('Pits', 'BackgroundScreen', 'Back'),
    ]);
    const changed = run(attached, [setScreen('Back', 'Kind', 'normal')]);
    for (const screen of screensOf(changed)) {
      expect(screen).not.toHaveProperty('BackgroundLayerScreenId');
    }
    expect(changed.warnings).toEqual([
      '“Back” is no longer used by Main (as its background screen), Pits (as its background screen).',
    ]);
  });

  it('removes a formula as the editor does, and refuses one it cannot edit', () => {
    const set = run(four, [trigger('[Fuel] < 5')]);
    expect(screensOf(run(set, [trigger(null)]))[3]?.OverlayTriggerExpression).toEqual({
      Expression: '',
    });
    const [first, ...rest] = screensOf(four);
    const script = { Interpreter: 1, Expression: 'return 1' };
    const scripted = {
      ...four,
      dashboardPackage: {
        ...four.dashboardPackage,
        main: {
          ...four.dashboardPackage.main,
          dashboard: {
            ...four.dashboardPackage.main.dashboard,
            Screens: [{ ...first, ScreenEnabledExpression: script }, ...rest],
          },
        },
      },
    };
    const change = { op: 'setScreen', setting: 'ScreenEnabledExpression' };
    expect(refusal(scripted, { ...change, formula: '1' })).toMatch(/NCalc/);
    expect(refusal(scripted, { ...change, formula: null })).toMatch(/NCalc/);
  });

  it('refuses a formula with an error, unless errors are allowed', () => {
    for (const change of [
      trigger('[Fuel] <'),
      { op: 'setScreen', setting: 'ScreenEnabledExpression', formula: 'nothing(1)' },
    ]) {
      expect(refusal(four, change)).toMatch(/Formula error/);
      expect(refusal(four, change, { allowErrors: true })).toBe('accepted');
    }
    expect(refusal(four, trigger(' '), { allowErrors: true })).toMatch(/non-empty/);
  });

  it('refuses wrong names, values and settings that do nothing on the screen', () => {
    const refusals: [unknown, RegExp][] = [
      [setScreen('Pits', 'PitScren', true), /Did you mean PitScreen/],
      [setScreen('Pits', 'colour', '#FFF'), /Expected: Kind, InGameScreen/],
      [setScreen('Pits', 'PitScreen', 1), /expected boolean/],
      [setScreen('Pits', 'Kind', 'Overlay'), /normal, overlay, background, foreground/],
      [setScreen('Pits', 'BackgroundColor', 'red'), /AARRGGBB/],
      [setScreen('Pits', 'Background', 'moon'), /No picture/],
      [setScreen('Pits', 'RenderingSkip', 1.5), /integer 0/],
      [setScreen('Pits', 'RenderingSkip', -1), /integer 0/],
      [setScreen('Pits', 'MinimumRefreshIntervalMS', -0.1), /number 0/],
      [setScreen('Alert', 'OverlayMinDuration', -1), /integer 0/],
      [setScreen('Alert', 'OverlayTriggerExpression', 'true'), /expected a formula/],
      [{ op: 'setScreen', setting: 'PitScreen', formula: '1' }, /expected a value/],
      [{ op: 'setScreen', setting: 'PitScreen' }, /exactly one/],
      [
        { op: 'setScreen', setting: 'OverlayTriggerExpression', formula: '1' },
        /overlay only.*Set Kind to overlay/,
      ],
      [setScreen('Alert', 'PitScreen', false), /normal screen only.*overlay/],
      [setScreen('Alert', 'AllowOverlays', false), /normal screen only/],
      [setScreen('Alert', 'BackgroundColor', '#112233'), /normal screen only/],
      [{ op: 'renameScreen', name: ' ' }, /needs a name/],
      [{ op: 'addScreen', name: '' }, /needs a name/],
    ];
    for (const [change, reason] of refusals) {
      expect(refusal(four, change, { allowErrors: true }), JSON.stringify(change)).toMatch(reason);
    }
  });

  it('warns of settings that a widget item has to switch on, until one does', () => {
    const widget = run(four, [newDial, { op: 'addScreen', widget: dial }]);
    const role = { op: 'setScreen', widget: dial, setting: 'PitScreen', value: false };
    expect(run(widget, [role]).warnings.join()).toMatch(/Dial.*EnableScreenRolesAndActivation/);
    const shown = run(widget, [
      { op: 'addItem', kind: 'WidgetItem', name: 'Dial' },
      { op: 'set', item: 'Dial', setting: 'FileName', value: dial },
      { op: 'set', item: 'Dial', setting: 'EnableScreenRolesAndActivation', value: true },
      role,
    ]);
    expect(shown.warnings).toEqual([]);
    expect(widgetOf(shown).dashboard.Screens?.[0]?.PitScreen).toBe(false);
    expect(screensOf(shown)[0]?.PitScreen).toBe(true);
    const overlay = { op: 'setScreen', widget: dial, setting: 'Kind', value: 'overlay' };
    expect(run(shown, [overlay]).warnings.join()).toMatch(/widget draws no overlay/);
    expect(
      refusal(run(shown, [overlay]), {
        op: 'setScreen',
        widget: dial,
        setting: 'OverlayTriggerExpression',
        formula: '1',
      }),
    ).toMatch(/widget draws no overlay/);
  });

  it('warns that a background is covered by the background screen', () => {
    const covered = run(four, [
      setScreen('Back', 'Kind', 'background'),
      setScreen('Main', 'BackgroundScreen', 'Back'),
      setScreen('Main', 'BackgroundColor', '#112233'),
    ]);
    expect(covered.warnings.join()).toMatch(/While the background screen is drawn/);
  });

  it('makes each game state show its own screen, with an overlay on low fuel', () => {
    const states: [string, string][] = [
      ['Main', 'InGameScreen'],
      ['Pits', 'PitScreen'],
      ['Back', 'IdleScreen'],
    ];
    const made = run(four, [
      ...states.flatMap(([screen, own]) =>
        states.filter(([, role]) => role !== own).map(([, role]) => setScreen(screen, role, false)),
      ),
      trigger('[Fuel] < 5'),
    ]);
    const { main: file, widgets } = made.dashboardPackage;
    const frame = (gameState: GameState, fuel: number) =>
      computeDashboardFrame(
        file,
        widgets,
        gameState,
        null,
        {
          inputs: new Map([['DataCorePlugin.GameData.Fuel', double(fuel)]]),
          field: [],
          hardware: new Map(),
        },
        { nowMs: 0, random: () => 0.5 },
        createLiveState(),
      );
    expect(frame('driving', 50).shown?.screenIndex).toBe(0);
    expect(frame('inPits', 50).shown?.screenIndex).toBe(1);
    expect(frame('idle', 50).shown?.screenIndex).toBe(2);
    expect(frame('driving', 50).layers.above).toHaveLength(0);
    expect(frame('driving', 3).layers.above).toHaveLength(1);
  });
});

describe('setFile', () => {
  const setFile = (setting: string, value: unknown, widget?: string) => ({
    op: 'setFile',
    setting,
    value,
    ...(widget === undefined ? {} : { widget }),
  });
  it('writes what the Dashboard settings write, in the main file or a widget', () => {
    const current = run(four, [newDial]);
    const values = [
      ['Author', 'Me'],
      ['Width', MAX_DASHBOARD_SIZE],
      ['Height', 1],
      ['BackgroundColor', '#FF102030'],
    ] as const;
    for (const fileName of [main, dial]) {
      for (const [key, value] of values) {
        parity(
          run(current, [setFile(key, value, fileName === dial ? dial : undefined)]),
          setDashboardSetting(current.dashboardPackage, fileName, key, value),
        );
      }
    }
    parity(
      run(current, [setFile('Title', 'Race'), setFile('Description', 'a\nb')]),
      setDashboardSetting(
        setDashboardSetting(current.dashboardPackage, main, 'Title', 'Race'),
        main,
        'Description',
        'a\r\nb',
      ),
    );
  });
  it('has the limits and refusals of the panel', () => {
    const current = run(four, [newDial]);
    for (const [change, reason] of [
      [setFile('Width', 0), /1\.\.8192/],
      [setFile('Height', MAX_DASHBOARD_SIZE + 1), /1\.\.8192/],
      [setFile('Width', 10.5), /integer/],
      [setFile('Title', ''), /Enter a name/],
      [setFile('Title', 'a/b'), /cannot contain/],
      [setFile('Title', 'Speed', dial), /renameWidget/],
      [setFile('BackgroundColor', 'blue'), /AARRGGBB/],
      [setFile('Autor', 'Me'), /Did you mean Author/],
      [{ op: 'setFile', setting: 'Author', formula: '1' }, /Unexpected field "formula"/],
    ] as const) {
      expect(refusal(current, change), JSON.stringify(change)).toMatch(reason);
    }
  });
});

describe('widget files', () => {
  const place = { op: 'addItem', kind: 'WidgetItem', name: 'Left' };
  const show = { op: 'set', item: 'Left', setting: 'FileName', value: dial };

  it('creates a widget as the editor does, which later changes fill and show', () => {
    const made = run(four, [newDial]);
    const { Id, Screens } = widgetOf(made).dashboard;
    parity(
      made,
      addWidget(four.dashboardPackage, {
        name: 'Dial',
        width: 200,
        height: 100,
        dashboardId: Id ?? '',
        screenId: Screens?.[0]?.ScreenId ?? '',
      }),
    );
    const filled = run(four, [
      newDial,
      { op: 'addVariable', widget: dial, name: 'Share' },
      { op: 'addScreen', widget: dial, name: 'Wet' },
      { op: 'addItem', widget: dial, screen: 'Wet', kind: 'TextItem' },
      place,
      show,
      { op: 'set', item: 'Left', setting: 'InitialScreenIndex', value: 1 },
      { op: 'set', item: 'Left', setting: 'Variables.Share', formula: '[Fuel]' },
    ]);
    expect(widgetOf(filled).dashboard.Screens?.[1]?.Items).toHaveLength(1);
    expect(screensOf(filled)[0]?.Items?.[0]?.props).toMatchObject({
      FileName: dial,
      InitialScreenIndex: 1,
    });
  });

  it('refuses names that are taken or invalid, and sizes as for a dashboard', () => {
    const current = run(four, [newDial]);
    for (const [change, reason] of [
      [{ ...newDial, name: 'dial' }, /already a widget/],
      [{ ...newDial, name: 'Dash' }, /dashboard itself/],
      [{ ...newDial, name: 'Other.djson' }, /Leave out/],
      [{ ...newDial, name: 'Other', width: 0 }, /1 to 8192/],
      [{ op: 'addWidget', name: 'Other' }, /1 to 8192/],
      [{ op: 'duplicateWidget', widget: dial, name: 'DIAL' }, /already a widget/],
      [{ op: 'duplicateWidget' }, /widget file/],
      [{ op: 'deleteWidget' }, /widget file/],
      [{ op: 'deleteWidget', widget: 'Other.djson' }, /No widget/],
    ] as const) {
      expect(refusal(current, change), JSON.stringify(change)).toMatch(reason);
    }
  });

  it('refuses a widget that would contain itself, also through another one', () => {
    const current = run(four, [
      newDial,
      { ...newDial, name: 'Outer' },
      { ...place, widget: 'Outer.djson' },
      { ...show, widget: 'Outer.djson' },
      { ...place, widget: dial },
    ]);
    for (const value of [dial, 'Outer.djson']) {
      expect(refusal(current, { ...show, widget: dial, value })).toMatch(/contain itself/);
    }
  });

  it('duplicates a widget with its guides and pictures, apart from the original', () => {
    const current = run(four, [
      newDial,
      { op: 'setScreen', widget: dial, setting: 'Background', value: 'flag' },
    ]);
    const [screen = ''] = screenIdentities(current.dashboardPackage, dial);
    const guided = { ...current, guides: withGuide(current.guides, screen, newGuide('x', 42)) };
    for (const [change, fileName] of [
      [{ op: 'duplicateWidget', widget: dial }, 'Dial 2.djson'],
      [{ op: 'duplicateWidget', widget: dial, name: 'Gauge' }, 'Gauge.djson'],
    ] as const) {
      const copied = run(guided, [change]);
      const copy = widgetOf(copied, fileName);
      const [own = ''] = screenIdentities(copied.dashboardPackage, fileName);
      expect(own).not.toBe(screen);
      expect(guidesOf(copied.guides, own)).toMatchObject([{ axis: 'x', at: 42 }]);
      expect(copy.images).toHaveLength(1);
      expect(copy.dashboard.Id).not.toBe(widgetOf(copied).dashboard.Id);
      const edited = run(copied, [{ op: 'addItem', widget: fileName, kind: 'TextItem' }]);
      expect(widgetOf(edited).dashboard.Screens?.[0]?.Items).toEqual([]);
    }
  });

  it('deletes a widget, and says what still uses it', () => {
    const unused = run(four, [newDial]);
    const gone = run(unused, [{ op: 'deleteWidget', widget: dial }]);
    parity(gone, deleteWidget(unused.dashboardPackage, dial));
    expect(gone.warnings).toEqual([]);
    const byFormula = { op: 'set', item: 'Right', setting: 'FileName', formula: "'Dial.djson'" };
    const used = run(unused, [place, show, { ...place, name: 'Right' }, byFormula]);
    const left = run(used, [{ op: 'deleteWidget', widget: dial }]);
    expect(left.warnings).toEqual([
      'Dial.djson is deleted. One item uses this widget. It stays, with a placeholder for the missing widget. A formula chooses the widget of one item, and may choose this one.',
    ]);
    expect(screensOf(left)[0]?.Items).toHaveLength(2);
  });
});

describe('itemsToWidget', () => {
  const box = { left: 100, top: 50, width: 120, height: 40 };
  const current = run(four, [
    { op: 'addVariable', name: 'Share', formula: '[Fuel] / 100' },
    { op: 'addItem', kind: 'RectangleItem', name: 'Box', ...box },
    { op: 'addItem', kind: 'ImageItem', name: 'Flag', left: 110, top: 60, width: 20, height: 20 },
    { op: 'set', item: 'Flag', setting: 'AutoSize', value: false },
    { op: 'set', item: 'Flag', setting: 'Image', value: 'flag' },
    { op: 'set', item: 'Box', setting: 'Opacity', formula: '[variable.Share] * 100' },
    { op: 'addItem', kind: 'TextItem', name: 'Alone', left: 400 },
  ]);
  const turn = { op: 'itemsToWidget', items: ['Box', 'Flag'], name: 'Panel' };

  it('keeps names, places, received values, pictures and guides', () => {
    const [screen = ''] = screenIdentities(current.dashboardPackage, main);
    const guides = withGuide(current.guides, screen, newGuide('y', 7));
    const made = run({ ...current, guides }, [turn]);
    expect(made.warnings).toEqual([]);
    const items = screensOf(made)[0]?.Items ?? [];
    expect(items.map(({ props }) => props['Name'])).toEqual(['Panel', 'Alone']);
    expect(items[0]?.props).toMatchObject({
      FileName: 'Panel.djson',
      Left: 100,
      Top: 50,
      Width: 120,
      Height: 40,
      Variables: {
        DashboardVariables: [
          { VariableName: 'Share', ValueExpression: { Expression: '[variable.Share]' } },
        ],
      },
    });
    const widget = widgetOf(made, 'Panel.djson');
    expect(widget.dashboard).toMatchObject({ BaseWidth: 120, BaseHeight: 40 });
    const inside = itemsWithPaths(widget.dashboard.Screens?.[0]?.Items ?? [], SCREEN);
    expect(inside.map(({ item }) => item.props)).toMatchObject([
      { Name: 'Box', Left: 0, Top: 0 },
      { Name: 'Flag', Left: 10, Top: 10, Image: 'flag' },
    ]);
    expect(widget.images).toHaveLength(1);
    expect(guidesOf(made.guides, screen)).toMatchObject([{ axis: 'y', at: 7 }]);
  });

  it('gives the notices of the editor as warnings', () => {
    const moving = run(current, [
      { op: 'set', item: 'Box', setting: 'Left', formula: "setvalue('place', 3)" },
      { op: 'set', item: 'Alone', setting: 'Left', formula: "getvalue('place', 0)" },
      turn,
    ]);
    expect(moving.warnings.join('\n')).toMatch(/Formulas place or size “Box”/);
    expect(moving.warnings.join('\n')).toMatch(/This formula stays as it is.*Box/);
  });

  it('refuses locked items, a taken name and a name that items ask for', () => {
    const locked = {
      ...current,
      dashboardPackage: setItemLocks(current.dashboardPackage, main, 0, ['0'], true),
    };
    expect(refusal(locked, turn)).toMatch(/lock/i);
    expect(refusal(current, { ...turn, name: undefined })).toMatch(/name/);
    expect(refusal(current, { ...turn, name: 'Dash' })).toMatch(/dashboard itself/);
    const asking = run(current, [
      newDial,
      { op: 'addItem', kind: 'WidgetItem', name: 'Left' },
      { op: 'set', item: 'Left', setting: 'FileName', value: dial },
      { op: 'deleteWidget', widget: dial },
    ]);
    expect(refusal(asking, { ...turn, name: 'Dial' })).toMatch(/already ask for/);
  });
});

it('copies a picture into the widget whose screen gets it as background', () => {
  const [picture] = four.dashboardPackage.main.images ?? [];
  const made = run(four, [
    newDial,
    { op: 'setScreen', widget: dial, setting: 'Background', value: 'flag' },
  ]);
  expect(widgetOf(made).images?.[0]?.bytes).toBe(picture?.bytes);
  const cleared = run(made, [
    { op: 'setScreen', widget: dial, setting: 'Background', value: 'None' },
  ]);
  expect(widgetOf(cleared).dashboard.Screens?.[0]).not.toHaveProperty('Background');
});

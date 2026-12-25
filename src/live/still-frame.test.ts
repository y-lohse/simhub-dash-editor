import { describe, expect, it } from 'vitest';
import { int32 } from '../formula/values';
import type {
  Binding,
  DashboardFile,
  DashboardPackage,
  DashboardVariable,
  Item,
  Screen,
  TextItem,
} from '../model/dashboard';
import { screenIdentity } from '../model/screen-identity';
import { computeDashboardFrame, type DashboardFrame } from './compute-frame';
import { copyLiveState, createLiveState } from './live-state';
import { computeStill, type LiveMoment } from './still-frame';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';

const formula = (Expression: string): Binding => ({
  kind: 'Formula',
  props: { Mode: 2, Formula: { Expression } },
});

const showing = (expression: string, props: Partial<TextItem['props']> = {}): Item => ({
  kind: 'TextItem',
  props: {
    $type: `${MODELS}.TextItem, SimHub.Plugins`,
    Visible: true,
    Text: 'written',
    ...props,
    Bindings: { Text: formula(expression) },
  },
});

const widget: Item = {
  kind: 'WidgetItem',
  props: { $type: `${MODELS}.WidgetItem, SimHub.Plugins`, Visible: true, FileName: 'Inner.djson' },
};

const count = (name: string): DashboardVariable => ({
  VariableName: name,
  ValueExpression: { Expression: `if(isnull([variable.${name}]), 0, [variable.${name}]) + 1` },
});

const file = (
  fileName: string,
  Screens: Screen[],
  DashboardVariables: DashboardVariable[] = [],
): DashboardFile => ({
  fileName,
  dashboard: { Screens, Variables: { DashboardVariables } },
  metadata: null,
  images: null,
});

/** Everything that would go on if a frame were computed on the running dashboard's state. */
const memories = [
  showing('[variable.N]'),
  showing("setvalue('n', isnull(getvalue('n'), 0) + 1)"),
  showing('changed(500, [Rpms])'),
  showing('loopingtimer(10000)'),
  showing('[Rpms]', { RenderingSkip: 2 }),
  showing('[Rpms]', { MinimumRefreshIntervalMS: 40 }),
  widget,
];

const dashboard: DashboardPackage = {
  folderName: 'Main',
  main: file(
    'Main.djson',
    [
      { Name: 'Race', InGameScreen: true, Items: memories, BackgroundLayerScreenId: 'back' },
      { Name: 'Garage', IdleScreen: true, Items: [...memories, showing('activescreenname()')] },
      { Name: 'Back', ScreenId: 'back', IsBackgroundLayer: true, Items: memories },
      {
        Name: 'Alarm',
        IsOverlayLayer: true,
        OverlayTriggerExpression: { Expression: "rootdashboardscreenname() = 'Race'" },
        Items: [showing("'alarm'")],
      },
    ],
    [count('N')],
  ),
  widgets: [file('Inner.djson', [{ Items: [showing('[variable.Inner]')] }], [count('Inner')])],
  fonts: [],
  otherFiles: [],
};

const testValues = (rpms: number) => ({
  inputs: new Map([['DataCorePlugin.GameData.Rpms', int32(rpms)]]),
  field: [],
  hardware: new Map(),
});

/** What is drawn of a frame. */
const drawn = ({ live, layers }: DashboardFrame) => ({
  screen: live?.screen,
  widgets: live?.widgets,
  layers: [...layers.below, ...layers.above].map(({ screen, widgets }) => ({ screen, widgets })),
});

const texts = (items: readonly Item[] | undefined) =>
  (items ?? []).map((item) => (item.kind === 'TextItem' ? item.props.Text : null));

/** Plays the dashboard, then takes the moment of a last frame. */
function play({ main, widgets } = dashboard) {
  const state = createLiveState();
  const frame = (nowMs: number, rpms: number, screenIndex: number | null = null) =>
    computeDashboardFrame(
      main,
      widgets,
      'driving',
      screenIndex === null ? null : { file: main, screenIndex },
      testValues(rpms),
      { nowMs, random: () => 0 },
      state,
    );
  const take = (nowMs: number, rpms: number, screenIndex = 0) => {
    const moment: LiveMoment = {
      state: copyLiveState(state),
      shown: screenIdentity(main.dashboard.Screens?.[screenIndex], screenIndex),
      gameState: 'driving',
      testValues: testValues(rpms),
      time: { nowMs, random: () => 0 },
    };
    return { moment, canvas: frame(nowMs, rpms, screenIndex) };
  };
  return { state, frame, take };
}

describe('computeStill', () => {
  it('gives the screen on the canvas exactly as the frame showed it, as often as asked', () => {
    const { frame, take } = play();
    for (let i = 0; i < 7; i += 1) frame(i * 16, 100 + i);
    const { moment, canvas } = take(112, 107);

    expect(texts(canvas.live?.screen.Items)).toEqual(
      expect.arrayContaining(['8', 'True', '112', '107']),
    );
    expect(drawn(computeStill(dashboard, 0, moment))).toEqual(drawn(canvas));
    expect(drawn(computeStill(dashboard, 0, moment))).toEqual(drawn(canvas));
  });

  it('leaves the running dashboard as it is', () => {
    const run = (withStills: boolean) => {
      const { frame, take } = play();
      for (let i = 0; i < 5; i += 1) frame(i * 16, 100 + i);
      const { moment } = take(80, 105);
      if (withStills) for (const index of [0, 1, 0]) computeStill(dashboard, index, moment);
      return [96, 112, 128].map((nowMs) => drawn(frame(nowMs, 200)));
    };

    expect(run(true)).toEqual(run(false));
  });

  it('shows another screen in the same frame, with its values of now', () => {
    const { frame, take } = play();
    // On the canvas once, long ago.
    frame(0, 1, 1);
    for (let i = 1; i < 6; i += 1) frame(i * 16, 100 + i);
    const { moment, canvas } = take(96, 106);
    const still = computeStill(dashboard, 1, moment);

    const [counted, , , , skipped, held] = texts(still.live?.screen.Items);
    expect(counted).toBe(texts(canvas.live?.screen.Items)[0]);
    expect([skipped, held]).toEqual(['106', '106']);
    expect(texts(still.live?.screen.Items).at(-1)).toBe('Garage');
  });

  it('draws the background screen, and the overlays the screen itself would show', () => {
    const { frame, take } = play();
    frame(0, 1);
    frame(16, 1);
    const { moment } = take(32, 1);

    const race = computeStill(dashboard, 0, moment).layers;
    expect(race.below.map(({ screenIndex }) => screenIndex)).toEqual([2]);
    expect(race.above.map(({ screenIndex }) => screenIndex)).toEqual([3]);
    const garage = computeStill(dashboard, 1, moment).layers;
    expect([garage.below, garage.above]).toEqual([[], []]);
  });
});

import { describe, expect, it } from 'vitest';
import { computeScreen, type LiveLayerScreen } from '../live/compute-screen';
import type { DashboardFile, DashboardPackage, Item, Screen } from '../model/dashboard';
import {
  createFrameThrottle,
  FRAME_INTERVAL_MS,
  liveSession,
  nextShownFrame,
  nextShownLayers,
  type LiveSession,
  type ShownFrame,
} from './live-loop';
import { NO_TEST_VALUES } from './test-values';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';

function text(name: string, formula?: string): Item {
  return {
    kind: 'TextItem',
    props: {
      $type: `${MODELS}.TextItem, SimHub.Plugins`,
      Name: name,
      Visible: true,
      Left: 0,
      Top: 0,
      Width: 100,
      Height: 20,
      Text: 'written',
      ...(formula === undefined
        ? {}
        : {
            Bindings: {
              Text: { kind: 'Formula', props: { Mode: 2, Formula: { Expression: formula } } },
            },
          }),
    },
  };
}

function dashboardFile(...screens: Item[][]): DashboardFile {
  return {
    fileName: 'Test.djson',
    dashboard: {
      BaseWidth: 800,
      BaseHeight: 480,
      Screens: screens.map((Items, i) => ({ Name: `Screen ${String(i)}`, Items })),
    },
    metadata: null,
    images: null,
  };
}

function dashboardPackage(main: DashboardFile): DashboardPackage {
  return { folderName: 'Test', main, widgets: [], fonts: [], otherFiles: [] };
}

function screenOf(file: DashboardFile, index: number): Screen {
  const screen = file.dashboard.Screens?.[index];
  if (screen === undefined) throw new Error('The test file has no such screen');
  return screen;
}

/** Runs the throttle on ten seconds of animation frames at `hz`; live frames per second. */
function liveFramesPerSecond(hz: number, jitterMs = 0): number {
  const due = createFrameThrottle();
  let count = 0;
  for (let i = 0; i < hz * 10; i++) {
    if (due(1234.5 + (i * 1000) / hz + (i % 2 === 0 ? jitterMs : -jitterMs))) count++;
  }
  return Math.round(count / 10);
}

describe('createFrameThrottle', () => {
  it('runs every animation frame of a 60 Hz display, jitter included', () => {
    expect(liveFramesPerSecond(60)).toBe(60);
    expect(liveFramesPerSecond(60, 3)).toBe(60);
  });

  it('runs 60 frames a second on faster displays', () => {
    expect(liveFramesPerSecond(120)).toBe(60);
    expect(liveFramesPerSecond(144)).toBe(60);
    expect(liveFramesPerSecond(240)).toBe(60);
  });

  it('runs every animation frame of a slower display', () => {
    expect(liveFramesPerSecond(30)).toBe(30);
    expect(liveFramesPerSecond(30, 5)).toBe(30);
  });

  it('runs the first frame and never two in the same 1/60 s', () => {
    const due = createFrameThrottle();
    expect(due(500)).toBe(true);
    expect(due(500)).toBe(false);
    expect(due(505)).toBe(false);
    expect(due(500 + FRAME_INTERVAL_MS)).toBe(true);
    expect(due(500 + FRAME_INTERVAL_MS + 5)).toBe(false);
  });

  it('starts again after a pause without catching up', () => {
    const due = createFrameThrottle();
    expect(due(0)).toBe(true);
    expect(due(10_000)).toBe(true);
    expect(due(10_005)).toBe(false);
    expect(due(10_000 + FRAME_INTERVAL_MS)).toBe(true);
  });
});

describe('nextShownFrame', () => {
  const frame = (
    file: DashboardFile,
    nowMs: number,
    session = liveSession(null, dashboardPackage(file)),
  ) =>
    computeScreen(
      file,
      screenOf(file, 0),
      [],
      NO_TEST_VALUES,
      { nowMs, random: () => 0 },
      session.state,
    );

  it('keeps the shown frame while a static screen stays the same', () => {
    const file = dashboardFile([text('static')]);
    const session = liveSession(null, dashboardPackage(file));
    const shown = nextShownFrame(null, frame(file, 0, session));
    expect(shown.screen).toBe(screenOf(file, 0));
    expect(nextShownFrame(shown, frame(file, FRAME_INTERVAL_MS, session))).toBe(shown);
    expect(nextShownFrame(shown, frame(file, 10_000, session))).toBe(shown);
  });

  it('shows a computed screen that differs from the shown one', () => {
    const file = dashboardFile([text('timer', 'loopingtimer(1000)')]);
    const session = liveSession(null, dashboardPackage(file));
    const first = nextShownFrame(null, frame(file, 0, session));
    const computed = frame(file, 100, session);
    const next = nextShownFrame(first, computed);
    expect(next).not.toBe(first);
    expect(next.screen).toBe(computed.screen);
  });

  it('shows changed problems on the same screen', () => {
    const screen = screenOf(dashboardFile([text('static')]), 0);
    const problem = { file: 'Test.djson', screen: 'Main', item: 'TextItem "x"', property: 'Text' };
    const widgets = new Map();
    const layerCopies = new Map();
    const shown: ShownFrame = {
      screen,
      widgets,
      layerCopies,
      problems: [{ ...problem, reason: 'first' }],
    };
    const variables = { values: new Map(), problems: [], widgets: new Map() };
    expect(
      nextShownFrame(shown, {
        screen,
        widgets: new Map(),
        layerCopies: new Map(),
        problems: [{ ...problem, reason: 'first' }],
        variables,
      }),
    ).toBe(shown);
    for (const problems of [
      [],
      [{ ...problem, reason: 'second' }],
      [{ ...problem, reason: 'first', file: 'Other.djson' }],
      [{ ...problem, reason: 'first', screen: 'Other' }],
      [{ ...problem, reason: 'first', item: 'TextItem "y"' }],
      [{ ...problem, reason: 'first', property: 'Left' }],
      [{ ...problem, reason: 'first', widget: 'Test.djson › Main › WidgetItem "w"' }],
      [{ ...problem, reason: 'first', copy: 'Layer "rows" copy 2' }],
      [
        { ...problem, reason: 'first' },
        { ...problem, reason: 'second' },
      ],
    ]) {
      const next = nextShownFrame(shown, { screen, widgets, layerCopies, problems, variables });
      expect(next).not.toBe(shown);
      expect(next.problems).toEqual(problems);
    }
  });

  it('shows a frame whose widget screens changed', () => {
    const screen = screenOf(dashboardFile([text('static')]), 0);
    const widget = screenOf(dashboardFile([text('in widget')]), 0);
    const other = screenOf(dashboardFile([text('in widget')]), 0);
    const variables = { values: new Map(), problems: [], widgets: new Map() };
    const shown: ShownFrame = {
      screen,
      widgets: new Map([['0', { screenIndex: 0, screen: widget }]]),
      layerCopies: new Map(),
      problems: [],
    };
    const same = new Map([['0', { screenIndex: 0, screen: widget }]]);
    const layerCopies = new Map();
    expect(
      nextShownFrame(shown, { screen, widgets: same, layerCopies, problems: [], variables }),
    ).toBe(shown);
    for (const widgets of [
      new Map(),
      new Map([['0', { screenIndex: 0, screen: other }]]),
      new Map([['0', { screenIndex: 1, screen: widget }]]),
      new Map([['1', { screenIndex: 0, screen: widget }]]),
      new Map([
        ['0', { screenIndex: 0, screen: widget }],
        ['1', { screenIndex: 0, screen: widget }],
      ]),
    ]) {
      const next = nextShownFrame(shown, { screen, widgets, layerCopies, problems: [], variables });
      expect(next).not.toBe(shown);
      expect(next.widgets).toBe(widgets);
    }
  });

  it('shows a frame whose layer copies changed', () => {
    const file = dashboardFile([text('a'), text('b')]);
    const [a, b] = screenOf(file, 0).Items ?? [];
    if (a === undefined || b === undefined) throw new Error('The test screen has two items');
    const screen = screenOf(dashboardFile([text('static')]), 0);
    const variables = { values: new Map(), problems: [], widgets: new Map() };
    const widgets = new Map();
    const shown: ShownFrame = {
      screen,
      widgets,
      layerCopies: new Map([['0@2', [a]]]),
      problems: [],
    };
    const same = new Map([['0@2', [a]]]);
    expect(
      nextShownFrame(shown, { screen, widgets, layerCopies: same, problems: [], variables }),
    ).toBe(shown);
    for (const layerCopies of [
      new Map(),
      new Map([['0@2', [b]]]),
      new Map([['0@2', [a, b]]]),
      new Map([['0@3', [a]]]),
      new Map([
        ['0@2', [a]],
        ['0@3', [a]],
      ]),
    ]) {
      const next = nextShownFrame(shown, { screen, widgets, layerCopies, problems: [], variables });
      expect(next).not.toBe(shown);
      expect(next.layerCopies).toBe(layerCopies);
    }
  });

  it('keeps a broken formula listed once frame after frame without a new frame', () => {
    const file = dashboardFile([text('broken', '1 +')]);
    const session = liveSession(null, dashboardPackage(file));
    const shown = nextShownFrame(null, frame(file, 0, session));
    expect(shown.problems).toEqual([
      expect.objectContaining({ item: 'TextItem "broken"', property: 'Text' }),
    ]);
    expect(nextShownFrame(shown, frame(file, FRAME_INTERVAL_MS, session))).toBe(shown);
  });
});

describe('liveSession', () => {
  it('keeps the state while the same dashboard is open, across screens', () => {
    const file = dashboardFile([text('timer', 'loopingtimer(1000)')], [text('other')]);
    const dashboard = dashboardPackage(file);
    const timerText = (session: LiveSession, nowMs: number) => {
      const [item] =
        computeScreen(
          file,
          screenOf(file, 0),
          [],
          NO_TEST_VALUES,
          { nowMs, random: () => 0 },
          session.state,
        ).screen.Items ?? [];
      return item?.kind === 'TextItem' ? item.props.Text : undefined;
    };

    const session = liveSession(null, dashboard);
    expect(timerText(session, 1000)).toBe('0');
    const onOtherScreen = liveSession(session, dashboard);
    computeScreen(
      file,
      screenOf(file, 1),
      [],
      NO_TEST_VALUES,
      { nowMs: 1100, random: () => 0 },
      onOtherScreen.state,
    );
    const back = liveSession(onOtherScreen, dashboard);
    expect(back).toBe(session);
    expect(timerText(back, 1250)).toBe('250');
  });

  it('starts from a fresh state when another dashboard is opened', () => {
    const file = dashboardFile([text('timer', 'loopingtimer(1000)')]);
    const first = liveSession(null, dashboardPackage(file));
    computeScreen(
      file,
      screenOf(file, 0),
      [],
      NO_TEST_VALUES,
      { nowMs: 1000, random: () => 0 },
      first.state,
    );
    expect(first.state.bindings.size).toBe(1);

    const other = dashboardPackage(file);
    const next = liveSession(first, other);
    expect(next.dashboardPackage).toBe(other);
    expect(next.state).not.toBe(first.state);
    expect(next.state.bindings.size).toBe(0);
    expect(next.state.formulas.size).toBe(0);
    expect(next.state.storedValues.size).toBe(0);
  });
});

describe('nextShownLayers', () => {
  const screen: Screen = { Name: 'Pop', Items: [] };
  const layer = (extra: Partial<LiveLayerScreen> = {}): LiveLayerScreen => ({
    screenIndex: 1,
    screen,
    problems: [],
    variables: { problems: [], widgets: new Map() },
    widgets: new Map(),
    layerCopies: new Map(),
    ...extra,
  });

  it('keeps the shown layers while the same layer screens draw the same', () => {
    const shown = { below: [layer()], above: [] };
    expect(nextShownLayers(shown, { below: [layer()], above: [] })).toBe(shown);
  });

  it('takes the new layers when a layer screen comes, goes or changes', () => {
    const shown = { below: [], above: [layer()] };
    for (const computed of [
      { below: [], above: [] },
      { below: [layer()], above: [] },
      { below: [], above: [layer(), layer({ screenIndex: 2 })] },
      { below: [], above: [layer({ screenIndex: 2 })] },
      { below: [], above: [layer({ screen: { ...screen } })] },
      {
        below: [],
        above: [
          layer({
            problems: [{ file: 'f', screen: 'Pop', item: 'i', property: 'Text', reason: 'r' }],
          }),
        ],
      },
    ]) {
      expect(nextShownLayers(shown, computed)).toBe(computed);
    }
    expect(nextShownLayers(null, shown)).toBe(shown);
  });
});

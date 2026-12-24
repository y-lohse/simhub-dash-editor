import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { DashboardPackage } from './dashboard';
import { serializeDjson } from './export-djson';
import { hasOwnLock, isLocked, setItemLocks } from './item-lock';
import { parseDjson } from './parse-djson';

const type = (name: string) =>
  `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${name}, SimHub.Plugins`;

const source = {
  Screens: [
    {
      Items: [
        { $type: type('RectangleItem'), Name: 'plain', Unknown: 1, Left: 2 },
        { $type: type('RectangleItem'), IsFreezed: 'yes', Name: 'wrong' },
        { $type: type('DialGaugeItem'), Name: 'dial', Extra: { a: [1] }, Left: 3 },
        {
          $type: type('Layer'),
          IsFreezed: true,
          Childrens: [{ $type: type('RectangleItem'), Name: 'child' }],
        },
        {
          $type: type('GroupItem'),
          Childrens: [{ $type: type('RectangleItem'), IsFreezed: true }],
        },
        { $type: type('DialGaugeItem'), IsFreezed: 'yes', Name: 'odd' },
      ],
    },
  ],
};

function open(): DashboardPackage {
  const parsed = parseDjson(strToU8(JSON.stringify(source)), 'Test.djson');
  if (!parsed.ok) throw new Error('The test dashboard does not parse');
  return {
    folderName: 'Test',
    main: { fileName: 'Test.djson', dashboard: parsed.value, metadata: null, images: null },
    widgets: [],
    fonts: [],
    otherFiles: [],
  };
}

const itemsOf = (dashboardPackage: DashboardPackage) =>
  dashboardPackage.main.dashboard.Screens?.[0]?.Items ?? [];

const exported = (dashboardPackage: DashboardPackage) =>
  serializeDjson(dashboardPackage.main.dashboard);

const lock = (dashboardPackage: DashboardPackage, paths: string[], locked: boolean) =>
  setItemLocks(dashboardPackage, 'Test.djson', 0, paths, locked);

describe('isLocked', () => {
  it('is true for a locked item and everything in a locked container', () => {
    const items = itemsOf(open());
    const paths = ['0', '1', '2', '3', '3.0', '4', '4.0', '5'];
    expect(paths.filter((path) => isLocked(items, path))).toEqual(['3', '3.0', '4.0']);
  });

  it('leaves the own padlock of an item in a locked container open', () => {
    const layer = itemsOf(open())[3];
    const child = layer?.kind === 'Layer' ? layer.props.Childrens?.[0] : undefined;
    expect(child && hasOwnLock(child)).toBe(false);
  });
});

describe('setItemLocks', () => {
  it('writes only IsFreezed: true, and removes it again', () => {
    const before = open();
    const locked = lock(before, ['0', '2'], true);
    const expected = structuredClone(source);
    const [plain, , dial] = expected.Screens[0]?.Items ?? [];
    Object.assign(plain ?? {}, { IsFreezed: true });
    Object.assign(dial ?? {}, { IsFreezed: true });
    // Compared as text, so that the order of the keys counts.
    expect(exported(locked)).toBe(JSON.stringify(expected));
    expect(exported(lock(locked, ['0', '2'], false))).toBe(JSON.stringify(source));
  });

  it('keeps a wrongly typed IsFreezed until the item is locked', () => {
    const before = open();
    expect(lock(before, ['1', '5'], false)).toBe(before);
    expect(exported(before)).toBe(JSON.stringify(source));
    const locked = lock(before, ['1', '5'], true);
    const expected = structuredClone(source);
    for (const index of [1, 5]) {
      Object.assign(expected.Screens[0]?.Items[index] ?? {}, { IsFreezed: true });
    }
    expect(exported(locked)).toBe(JSON.stringify(expected));
  });

  it('returns the package itself when nothing changes', () => {
    const before = open();
    expect(lock(before, ['3'], true)).toBe(before);
    expect(lock(before, ['0', '2'], false)).toBe(before);
  });
});

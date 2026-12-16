import { describe, expect, it } from 'vitest';
import type { GroupItemProps } from '../model/dashboard';
import type { Box } from './geometry';
import { layoutGroupChildren } from './group-layout';

const size = { width: 240, height: 110 };

function group(props: Partial<GroupItemProps>): GroupItemProps {
  return {
    $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.GroupItem, SimHub.Plugins',
    ...props,
  };
}

function box(left: number, top: number, width: number, height: number): Box {
  return { left, top, width, height };
}

// The children of the regression fixture's GroupItem layout screen: tall ones for vertical
// stacking, wide ones across.
const rows = [box(0, 0, 60, 20), box(30, 0, 100, 25), box(60, 0, 140, 30)];
const columns = [box(0, 0, 40, 30), box(0, 20, 50, 50), box(0, 40, 60, 70)];

function layout(props: Partial<GroupItemProps>, children: (Box | null)[]) {
  const warnings: string[] = [];
  const placed = layoutGroupChildren(group(props), size, children, 'GroupItem "g"', warnings);
  return { placed, warnings };
}

const tops = (placed: (Box | null)[]) => placed.map((b) => b?.top);
const lefts = (placed: (Box | null)[]) => placed.map((b) => b?.left);

describe('layoutGroupChildren', () => {
  it('leaves every child where it is with ChildsPositioning 0 or absent', () => {
    const props = { ChildAlignmentHorizontal: 3, GroupPadding: { PaddingTop: 9 } };
    expect(layout({ ChildsPositioning: 0, ...props }, rows).placed).toEqual(rows);
    expect(layout(props, rows).placed).toEqual(rows);
  });

  describe('vertical (1)', () => {
    it('stacks from the top, from the middle or from the bottom', () => {
      expect(tops(layout({ ChildsPositioning: 1 }, rows).placed)).toEqual([0, 20, 45]);
      // Stack 75 high in 110.
      expect(
        tops(layout({ ChildsPositioning: 1, ChildsPositioningAlignment: 1 }, rows).placed),
      ).toEqual([17.5, 37.5, 62.5]);
      expect(
        tops(layout({ ChildsPositioning: 1, ChildsPositioningAlignment: 2 }, rows).placed),
      ).toEqual([35, 55, 80]);
    });

    it('keeps sizes and, with ChildAlignmentHorizontal 0, the children’s own Left', () => {
      const { placed } = layout({ ChildsPositioning: 1 }, rows);
      expect(placed).toEqual([box(0, 0, 60, 20), box(30, 20, 100, 25), box(60, 45, 140, 30)]);
    });

    it('starts at PaddingTop and offsets each child by its margins', () => {
      const { placed } = layout(
        {
          ChildsPositioning: 1,
          GroupPadding: { PaddingTop: 10 },
          ChildsMargin: { MarginTop: 2, MarginBottom: 3 },
        },
        rows,
      );
      // Slots 25, 30, 35 high from 10; each child 2 below its slot's start.
      expect(tops(placed)).toEqual([12, 37, 67]);
    });

    it('centres the stack ignoring GroupPadding but counting the margins', () => {
      const { placed } = layout(
        {
          ChildsPositioning: 1,
          ChildsPositioningAlignment: 1,
          GroupPadding: { PaddingTop: 30, PaddingBottom: 0 },
          ChildsMargin: { MarginTop: 5, MarginBottom: 5, MarginLeft: 5, MarginRight: 5 },
        },
        rows,
      );
      // Stack 105 in 110 starts at 2.5.
      expect(tops(placed)).toEqual([7.5, 37.5, 72.5]);
      expect(lefts(placed)).toEqual([0, 30, 60]);
    });

    it('subtracts MarginBottom twice when aligned to the bottom', () => {
      const { placed } = layout(
        {
          ChildsPositioning: 1,
          ChildsPositioningAlignment: 2,
          GroupPadding: { PaddingBottom: 15 },
          ChildsMargin: { MarginBottom: 5 },
        },
        rows,
      );
      // Stack 90; start 110 − 90 − 15 − 5 = 0.
      expect(tops(placed)).toEqual([0, 25, 55]);
    });

    it('places each child across by ChildAlignmentHorizontal', () => {
      const across = (props: Partial<GroupItemProps>) =>
        layout({ ChildsPositioning: 1, ...props }, rows).placed;
      expect(
        lefts(
          across({
            ChildAlignmentHorizontal: 1,
            GroupPadding: { PaddingLeft: 20 },
            ChildsMargin: { MarginLeft: 10 },
          }),
        ),
      ).toEqual([30, 30, 30]);
      // Centred on 120, padding ignored.
      expect(
        lefts(across({ ChildAlignmentHorizontal: 2, GroupPadding: { PaddingLeft: 40 } })),
      ).toEqual([90, 70, 50]);
      expect(
        lefts(
          across({
            ChildAlignmentHorizontal: 3,
            GroupPadding: { PaddingRight: 20 },
            ChildsMargin: { MarginRight: 10 },
          }),
        ),
      ).toEqual([150, 110, 70]);
      const stretched = across({
        ChildAlignmentHorizontal: 4,
        GroupPadding: { PaddingLeft: 20 },
        ChildsMargin: { MarginRight: 5 },
      });
      expect(stretched.map((b) => [b?.left, b?.width])).toEqual([
        [20, 215],
        [20, 215],
        [20, 215],
      ]);
      expect(stretched.map((b) => b?.height)).toEqual([20, 25, 30]);
    });

    it('ignores ChildAlignmentVertical', () => {
      const { placed } = layout({ ChildsPositioning: 1, ChildAlignmentVertical: 3 }, rows);
      expect(placed).toEqual(layout({ ChildsPositioning: 1 }, rows).placed);
    });
  });

  describe('horizontal (2)', () => {
    it('stacks from the left, from the middle or from the right', () => {
      expect(lefts(layout({ ChildsPositioning: 2 }, columns).placed)).toEqual([0, 40, 90]);
      // Stack 150 wide in 240.
      expect(
        lefts(layout({ ChildsPositioning: 2, ChildsPositioningAlignment: 1 }, columns).placed),
      ).toEqual([45, 85, 135]);
      expect(
        lefts(layout({ ChildsPositioning: 2, ChildsPositioningAlignment: 2 }, columns).placed),
      ).toEqual([90, 130, 180]);
    });

    it('keeps sizes and, with ChildAlignmentVertical 0, the children’s own Top', () => {
      const { placed } = layout({ ChildsPositioning: 2 }, columns);
      expect(placed).toEqual([box(0, 0, 40, 30), box(40, 20, 50, 50), box(90, 40, 60, 70)]);
    });

    it('starts at PaddingLeft and offsets each child by its margins', () => {
      const { placed } = layout(
        {
          ChildsPositioning: 2,
          GroupPadding: { PaddingLeft: 10 },
          ChildsMargin: { MarginLeft: 2, MarginRight: 3 },
        },
        columns,
      );
      expect(lefts(placed)).toEqual([12, 57, 112]);
    });

    it('subtracts MarginRight only once when aligned to the right', () => {
      const { placed } = layout(
        {
          ChildsPositioning: 2,
          ChildsPositioningAlignment: 2,
          GroupPadding: { PaddingRight: 20 },
          ChildsMargin: { MarginRight: 10 },
        },
        columns,
      );
      // Stack 180; start 240 − 180 − 20 = 40.
      expect(lefts(placed)).toEqual([40, 90, 150]);
    });

    it('places each child across by ChildAlignmentVertical', () => {
      const across = (props: Partial<GroupItemProps>) =>
        layout({ ChildsPositioning: 2, ...props }, columns).placed;
      expect(
        tops(
          across({
            ChildAlignmentVertical: 1,
            GroupPadding: { PaddingTop: 10 },
            ChildsMargin: { MarginTop: 5 },
          }),
        ),
      ).toEqual([15, 15, 15]);
      expect(tops(across({ ChildAlignmentVertical: 2, GroupPadding: { PaddingTop: 40 } }))).toEqual(
        [40, 30, 20],
      );
      expect(
        tops(
          across({
            ChildAlignmentVertical: 3,
            GroupPadding: { PaddingBottom: 10 },
            ChildsMargin: { MarginBottom: 5 },
          }),
        ),
      ).toEqual([65, 45, 25]);
      const stretched = across({
        ChildAlignmentVertical: 4,
        GroupPadding: { PaddingTop: 10 },
        ChildsMargin: { MarginBottom: 5 },
      });
      expect(stretched.map((b) => [b?.top, b?.height])).toEqual([
        [10, 95],
        [10, 95],
        [10, 95],
      ]);
      expect(stretched.map((b) => b?.width)).toEqual([40, 50, 60]);
    });

    it('ignores ChildAlignmentHorizontal', () => {
      const { placed } = layout({ ChildsPositioning: 2, ChildAlignmentHorizontal: 3 }, columns);
      expect(placed).toEqual(layout({ ChildsPositioning: 2 }, columns).placed);
    });
  });

  it('stretches every child over the group minus padding and margins, Left using MarginBottom', () => {
    const { placed } = layout(
      {
        ChildsPositioning: 3,
        ChildsPositioningAlignment: 2,
        ChildAlignmentHorizontal: 1,
        GroupPadding: { PaddingLeft: 10, PaddingTop: 20, PaddingRight: 30, PaddingBottom: 40 },
        ChildsMargin: { MarginLeft: 1, MarginTop: 2, MarginRight: 3, MarginBottom: 4 },
      },
      rows,
    );
    expect(placed).toEqual([box(14, 22, 196, 44), box(14, 22, 196, 44), box(14, 22, 196, 44)]);
  });

  it('skips the children given as null, in the stack size too', () => {
    const [first, , third] = rows;
    const children = [first ?? null, null, third ?? null];
    expect(tops(layout({ ChildsPositioning: 1 }, children).placed)).toEqual([0, undefined, 20]);
    // Stack 50 high.
    expect(
      tops(layout({ ChildsPositioning: 1, ChildsPositioningAlignment: 1 }, children).placed),
    ).toEqual([30, undefined, 50]);
    expect(layout({ ChildsPositioning: 3 }, children).placed[1]).toBeNull();
  });

  it('warns about values SimHub does not know and does what its code does with them', () => {
    const unknownPositioning = layout({ ChildsPositioning: 7 }, rows);
    expect(unknownPositioning.placed).toEqual(rows);
    expect(unknownPositioning.warnings).toEqual([
      'GroupItem "g" has ChildsPositioning 7, which SimHub does not know; its items are drawn at their own positions.',
    ]);

    const unknownAlignment = layout(
      {
        ChildsPositioning: 1,
        ChildsPositioningAlignment: 5,
        ChildAlignmentHorizontal: 9,
        GroupPadding: { PaddingTop: 10 },
      },
      rows,
    );
    expect(unknownAlignment.placed).toEqual([
      box(0, 0, 60, 20),
      box(30, 20, 100, 25),
      box(60, 45, 140, 30),
    ]);
    expect(unknownAlignment.warnings).toEqual([
      'GroupItem "g" has ChildsPositioningAlignment 5, which SimHub does not know; like SimHub, its items are stacked from 0.',
      'GroupItem "g" has ChildAlignmentHorizontal 9, which SimHub does not know; its items keep their own position across the stack.',
    ]);
  });

  it.each([
    [1, 'ChildAlignmentHorizontal', 5],
    [1, 'ChildAlignmentHorizontal', -1],
    [2, 'ChildAlignmentVertical', 5],
    [2, 'ChildAlignmentVertical', -1],
  ] as const)(
    'with ChildsPositioning %i, warns about %s %i and keeps the items’ own position across',
    (positioning, key, value) => {
      const children = positioning === 1 ? rows : columns;
      const known = layout({ ChildsPositioning: positioning }, children).placed;
      const { placed, warnings } = layout(
        { ChildsPositioning: positioning, [key]: value },
        children,
      );
      expect(placed).toEqual(known);
      expect(warnings).toEqual([
        `GroupItem "g" has ${key} ${String(value)}, which SimHub does not know; its items keep their own position across the stack.`,
      ]);
    },
  );
});

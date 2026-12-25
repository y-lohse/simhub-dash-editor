import { describe, expect, it } from 'vitest';
import { pointerTurn, turnedRotation, whyNotRotatable } from './rotate-items';
import { parseDjson } from './parse-djson';

const centre = { x: 100, y: 100 };
const east = { x: 150, y: 100 };
const south = { x: 100, y: 150 };
const west = { x: 50, y: 100 };

describe('pointerTurn', () => {
  it('is the angle gone clockwise around the centre, wherever the press was', () => {
    expect(pointerTurn(centre, east, south)).toBeCloseTo(90);
    expect(pointerTurn(centre, south, east)).toBeCloseTo(-90);
    expect(pointerTurn(centre, { x: 150, y: 50 }, { x: 150, y: 150 })).toBeCloseTo(90);
  });

  it('takes the short way across 9 o’clock', () => {
    expect(pointerTurn(centre, { x: 50, y: 99 }, { x: 50, y: 101 })).toBeCloseTo(-2.29, 1);
    expect(Math.abs(pointerTurn(centre, east, west))).toBeCloseTo(180);
  });
});

describe('turnedRotation', () => {
  it('gives whole degrees from -180 to 180', () => {
    expect(turnedRotation(0, 44.6, false)).toBe(45);
    expect(turnedRotation(170, 20, false)).toBe(-170);
    expect(turnedRotation(-170, -20, false)).toBe(170);
    expect(turnedRotation(720, 10, false)).toBe(10);
    expect(turnedRotation(33.5, 1, false)).toBe(35);
    expect(Object.is(turnedRotation(10, -10, false), 0)).toBe(true);
  });

  it('keeps the value from the file of an item not turned', () => {
    expect(turnedRotation(720, 0.2, false)).toBe(720);
    expect(turnedRotation(33.5, 0, true)).toBe(33.5);
  });

  it('gives multiples of 15 of the resulting angle with Shift', () => {
    expect(turnedRotation(33, 4, true)).toBe(30);
    expect(turnedRotation(33, 8, true)).toBe(45);
    expect(turnedRotation(160, 45, true)).toBe(-150);
    expect(turnedRotation(0, -7, true)).toBe(0);
  });
});

describe('whyNotRotatable', () => {
  const type = (name: string) =>
    `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${name}, SimHub.Plugins`;
  const bound = (key: string) => ({ [key]: { Formula: { Expression: '1' }, Mode: 2 } });
  const rectangle = (more: object) => ({ $type: type('RectangleItem'), ...more });
  const json = JSON.stringify({
    Screens: [
      {
        Items: [
          { $type: type('Layer'), Childrens: [rectangle({})] },
          { $type: type('DialGaugeItem') },
          rectangle({ Bindings: bound('Rotation') }),
          rectangle({ Bindings: { ...bound('Left'), ...bound('Width') } }),
          { $type: type('GroupItem'), IsFreezed: true, Childrens: [rectangle({})] },
        ],
      },
    ],
  });
  const parsed = parseDjson(new TextEncoder().encode(json), 'Test.djson');
  if (!parsed.ok) throw new Error(parsed.error.message);
  const items = parsed.value.Screens?.[0]?.Items ?? [];

  it('refuses layers, unknown types, locked items and, live, a Rotation formula', () => {
    expect(whyNotRotatable(items, '0', true)).toBe('layer');
    expect(whyNotRotatable(items, '0.0', true)).toBeNull();
    expect(whyNotRotatable(items, '1', true)).toBe('unsupported');
    expect(whyNotRotatable(items, '2', true)).toBe('formula');
    expect(whyNotRotatable(items, '2', false)).toBeNull();
    expect(whyNotRotatable(items, '3', true)).toBeNull();
    expect(whyNotRotatable(items, '4.0', false)).toBe('lock');
  });
});

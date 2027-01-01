import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { startingScale, withColourScale, withoutColourScale } from '../model/edit-colour-scale';
import { itemFormula } from '../model/item-formulas';
import { parseDjson } from '../model/parse-djson';
import type { Item } from '../model/dashboard';
import { rewrittenFormula } from './rewritten-formula';

function rectangle(): Item {
  const $type = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.RectangleItem, SimHub.Plugins';
  const json = JSON.stringify({ Screens: [{ Items: [{ $type, BackgroundColor: '#FF112233' }] }] });
  const result = parseDjson(strToU8(json), 'Test.djson');
  const item = result.ok ? result.value.Screens?.[0]?.Items?.[0] : undefined;
  if (item === undefined) throw new Error('No item');
  return item;
}

const toScale = (item: Item, property: string) =>
  withColourScale(item, property, startingScale(null));
const toColour = (item: Item, property: string) => withoutColourScale(item, property);

describe('rewrittenFormula', () => {
  it('gives a setting without a formula a colour scale with no text', () => {
    const item = rectangle();
    const scaled = rewrittenFormula(item, 'BackgroundColor', true, toScale);
    const binding = itemFormula(scaled, 'BackgroundColor');
    expect(binding?.kind).toBe('ColorGradient');
    expect(binding?.kind === 'ColorGradient' && binding.props.Formula?.Expression).toBe('');
    expect(scaled.props).toMatchObject({ BackgroundColor: '#FF112233' });
  });

  it('leaves the fixed value alone when the scale is taken back with nothing typed', () => {
    const item = rectangle();
    const scaled = rewrittenFormula(item, 'BackgroundColor', true, toScale);
    const back = rewrittenFormula(scaled, 'BackgroundColor', true, toColour);
    expect(back).toEqual(item);
  });

  it('keeps an empty formula that the session did not add', () => {
    const scaled = rewrittenFormula(rectangle(), 'BackgroundColor', true, toScale);
    const back = rewrittenFormula(scaled, 'BackgroundColor', false, toColour);
    expect(itemFormula(back, 'BackgroundColor')?.kind).toBe('Formula');
  });

  it('adds nothing for a change that changes nothing', () => {
    const item = rectangle();
    expect(rewrittenFormula(item, 'BackgroundColor', true, toColour)).toBe(item);
  });
});

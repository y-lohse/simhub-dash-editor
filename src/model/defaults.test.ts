import { describe, expect, it } from 'vitest';
import type {
  BorderStyle,
  GroupItemProps,
  ImageItemProps,
  LayerProps,
  MarginStyle,
  PaddingStyle,
  RectangleItemProps,
  TextItemProps,
} from './dashboard';
import {
  BORDER_STYLE_DEFAULTS,
  GROUP_ITEM_DEFAULTS,
  IMAGE_ITEM_DEFAULTS,
  MARGIN_STYLE_DEFAULTS,
  PADDING_STYLE_DEFAULTS,
  ITEM_DEFAULTS,
  LAYER_DEFAULTS,
  TEXT_ITEM_DEFAULTS,
  effective,
} from './defaults';

const RECTANGLE = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.RectangleItem, SimHub.Plugins';
const TEXT = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.TextItem, SimHub.Plugins';
const IMAGE = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.ImageItem, SimHub.Plugins';
const LAYER = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.Layer, SimHub.Plugins';
const GROUP = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.GroupItem, SimHub.Plugins';

describe('effective', () => {
  it('returns the default for an omitted key', () => {
    const props: RectangleItemProps = { $type: RECTANGLE, Name: 'bg' };
    expect(effective(props, ITEM_DEFAULTS, 'Opacity')).toBe(100);
    expect(effective(props, ITEM_DEFAULTS, 'BlinkDelay')).toBe(250);
    expect(effective(props, ITEM_DEFAULTS, 'BlinkEnabled')).toBe(false);
  });

  it('returns the value from the file, including falsy ones', () => {
    const props: RectangleItemProps = { $type: RECTANGLE, Opacity: 0, BlinkDelay: 800 };
    expect(effective(props, ITEM_DEFAULTS, 'Opacity')).toBe(0);
    expect(effective(props, ITEM_DEFAULTS, 'BlinkDelay')).toBe(800);
  });

  it('does not add the default to the props', () => {
    const props: TextItemProps = { $type: TEXT, Text: '9' };
    effective(props, TEXT_ITEM_DEFAULTS, 'CharWidth');
    effective(props, TEXT_ITEM_DEFAULTS, 'Opacity');
    expect(props).toEqual({ $type: TEXT, Text: '9' });
  });

  it('resolves per-type defaults on top of the item ones', () => {
    const layer: LayerProps = { $type: LAYER, Repetitions: 3 };
    expect(effective(layer, LAYER_DEFAULTS, 'Repetitions')).toBe(3);
    expect(effective(layer, LAYER_DEFAULTS, 'RepeatTopOffset')).toBe(30);
    expect(effective(layer, LAYER_DEFAULTS, 'Opacity')).toBe(100);

    const text: TextItemProps = { $type: TEXT };
    expect(effective(text, TEXT_ITEM_DEFAULTS, 'CharWidth')).toBe(40);
    expect(effective(text, TEXT_ITEM_DEFAULTS, 'SpecialCharsWidth')).toBe(20);

    const image: ImageItemProps = { $type: IMAGE, Image: 'engine' };
    expect(effective(image, IMAGE_ITEM_DEFAULTS, 'AutoSizeScale')).toBe(1);

    const group: GroupItemProps = { $type: GROUP, ChildsPositioning: 1 };
    expect(effective(group, GROUP_ITEM_DEFAULTS, 'ChildsPositioning')).toBe(1);
    expect(effective(group, GROUP_ITEM_DEFAULTS, 'ChildsPositioningAlignment')).toBe(0);
    expect(effective(group, GROUP_ITEM_DEFAULTS, 'ChildAlignmentHorizontal')).toBe(0);
    expect(effective(group, GROUP_ITEM_DEFAULTS, 'ChildAlignmentVertical')).toBe(0);
    expect(effective(group, GROUP_ITEM_DEFAULTS, 'BackgroundColor')).toBe('#00FFFFFF');
  });

  it('resolves sub-object defaults', () => {
    const border: BorderStyle = { BorderColor: '#FF4E4E4E', BorderTop: 2 };
    expect(effective(border, BORDER_STYLE_DEFAULTS, 'BorderTop')).toBe(2);
    expect(effective(border, BORDER_STYLE_DEFAULTS, 'RadiusTopLeft')).toBe(0);

    const padding: PaddingStyle = { PaddingLeft: 20 };
    expect(effective(padding, PADDING_STYLE_DEFAULTS, 'PaddingLeft')).toBe(20);
    expect(effective(padding, PADDING_STYLE_DEFAULTS, 'PaddingTop')).toBe(0);
    const margin: MarginStyle = { MarginBottom: 5 };
    expect(effective(margin, MARGIN_STYLE_DEFAULTS, 'MarginBottom')).toBe(5);
    expect(effective(margin, MARGIN_STYLE_DEFAULTS, 'MarginRight')).toBe(0);
  });

  it('only accepts keys that have a default and belong to the props type', () => {
    const text: TextItemProps = { $type: TEXT };
    // @ts-expect-error -- no known default for Text
    effective(text, TEXT_ITEM_DEFAULTS, 'Text');
    // @ts-expect-error -- Repetitions is a Layer property, not a TextItem one
    effective(text, LAYER_DEFAULTS, 'Repetitions');
    expect(text).toEqual({ $type: TEXT });
  });

  it('rejects misspelt SimHub keys at compile time', () => {
    // @ts-expect-error -- misspelt Opacity: SimHub would ignore it silently, so the types must not
    const misspelt: TextItemProps = { $type: TEXT, Opactiy: 50 };
    expect(misspelt).toEqual({ $type: TEXT, Opactiy: 50 });
  });
});

import { describe, expect, it } from 'vitest';
import type { TextItem } from '../model/dashboard';
import { withTypedText } from './typed-text';

const item = (Text?: string): TextItem => ({
  kind: 'TextItem',
  props: {
    $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.TextItem, SimHub.Plugins',
    ...(Text === undefined ? {} : { Text }),
  },
});

const typed = (original: string | undefined, text: string) => {
  const before = item(original);
  return withTypedText(before, before, text).props;
};

describe('withTypedText', () => {
  it('keeps the line breaks of what was not typed over', () => {
    expect(typed('a\r\nb\nc', 'a\nb\nc!')).toMatchObject({ Text: 'a\r\nb\nc!' });
    expect(typed('a\nb', 'a\nb\nc')).toMatchObject({ Text: 'a\nb\nc' });
  });

  it('gives back the text the field was entered on once it is typed again', () => {
    const before = item('a\r\nb\nc');
    const changed = withTypedText(before, before, 'a\n');

    expect(withTypedText(changed, before, 'a\nb\nc').props).toEqual(before.props);
  });

  it('leaves no Text on an item that had none and is left empty', () => {
    const before = item();
    const changed = withTypedText(before, before, 'x');

    expect(withTypedText(changed, before, '').props).toEqual({
      $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.TextItem, SimHub.Plugins',
    });
  });
});

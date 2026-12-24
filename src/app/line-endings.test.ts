import { describe, expect, it } from 'vitest';
import { textareaText, withLineEndingsOf } from './line-endings';

describe('withLineEndingsOf', () => {
  it.each([
    ['a\r\nb', '\r\n'],
    ['a\nb', '\n'],
    ['a\rb', '\r'],
  ])('keeps the line breaks of %j', (replaced, ending) => {
    expect(withLineEndingsOf('x\ny\n\nz', replaced)).toBe(`x${ending}y${ending}${ending}z`);
  });

  it('writes Windows line breaks into a text that had none', () => {
    expect(withLineEndingsOf('x\ny', 'ab')).toBe('x\r\ny');
  });

  it('gives back an unchanged text of one kind of line break as it was', () => {
    const text = 'a\r\n\r\nb\r\n';
    expect(withLineEndingsOf(textareaText(text), text)).toBe(text);
  });
});

// SimHub writes `#AARRGGBB`; Mantine's colour picker speaks `#RRGGBBAA`.
import { formatColor, parseColor } from '../model/color';

/** The picker's colour for a SimHub colour; transparent white for one that cannot be read. */
export function pickerColor(color: string): string {
  return parseColor(color) === null
    ? '#ffffff00'
    : `#${color.slice(3)}${color.slice(1, 3)}`.toLowerCase();
}

/** The SimHub colour for the picker's `#RRGGBBAA`; undefined for anything else. */
export function fromPickerColor(picked: string): string | undefined {
  const color = parseColor(`#${picked.slice(7)}${picked.slice(1, 7)}`);
  return picked.length === 9 && color !== null ? formatColor(color) : undefined;
}

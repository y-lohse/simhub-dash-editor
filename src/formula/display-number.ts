import { decimalText } from './decimal';
import { problem, type NumericValue } from './values';

interface Magnitude {
  digits: bigint;
  scale: number;
}

const power = (places: number) => 10n ** BigInt(places);
const abs = (value: bigint) => (value < 0n ? -value : value);

function magnitude(value: NumericValue, precision = 0): Magnitude {
  switch (value.kind) {
    case 'double':
    case 'single': {
      const [mantissa = '0', exponent = '0'] = Math.abs(value.value)
        .toExponential((precision || (value.kind === 'double' ? 15 : 7)) - 1)
        .split('e');
      const digits = mantissa.replace('.', '');
      return { digits: BigInt(digits), scale: digits.length - 1 - Number(exponent) };
    }
    case 'decimal':
      return { digits: abs(value.coefficient), scale: value.scale };
    default:
      return { digits: abs(BigInt(value.value)), scale: 0 };
  }
}

function rounded({ digits, scale }: Magnitude, places: number): bigint {
  const shift = places - scale;
  if (shift >= 0) return digits * power(shift);
  const unit = power(-shift);
  return (digits + unit / 2n) / unit;
}

function point({ digits, scale }: Magnitude): number {
  return digits === 0n ? 1 : digits.toString().length - scale;
}

function fixed(digits: bigint, places: number): [string, string] {
  const text = digits.toString().padStart(places + 1, '0');
  const split = text.length - places;
  return [text.slice(0, split), text.slice(split)];
}

function exponentText(exponent: number, plus: boolean, width: number): string {
  return (exponent < 0 ? '-' : plus ? '+' : '') + String(Math.abs(exponent)).padStart(width, '0');
}

function scientific(value: Magnitude, whole: number, places: number) {
  let exponent = value.digits === 0n ? 0 : point(value) - whole;
  let digits = rounded({ ...value, scale: value.scale + exponent }, places);
  if (digits >= power(whole + places) && digits !== 0n) {
    exponent++;
    digits /= 10n;
  }
  return { digits, exponent };
}

function general(value: Magnitude, places: number, letter: string): string {
  if (value.digits === 0n) return '0';
  const { digits, exponent } = scientific(value, 1, places - 1);
  if (exponent < -4 || exponent >= places) {
    const [whole, fraction] = fixed(digits, places - 1);
    const tail = fraction.replace(/0+$/, '');
    return whole + (tail ? `.${tail}` : '') + letter + exponentText(exponent, true, 2);
  }
  const scale = places - 1 - exponent;
  const [whole, fraction] = fixed(digits, scale);
  const tail = fraction.replace(/0+$/, '');
  return whole + (tail ? `.${tail}` : '');
}

function grouped(whole: string): string {
  return whole.replace(/\B(?=(?:\d{3})+(?!\d))/g, ',');
}

function isNegative(value: NumericValue): boolean {
  return value.kind === 'decimal' ? value.coefficient < 0n : value.value < 0;
}

function standard(value: NumericValue, code: string, precision: number | undefined) {
  const upper = code.toUpperCase();
  const integral = value.kind === 'int32' || value.kind === 'int64';
  const floating = value.kind === 'double' || value.kind === 'single';
  const sign = isNegative(value) ? '-' : '';
  const expLetter = code === upper || upper === 'R' ? 'E' : 'e';
  if (upper === 'D' && integral)
    return (
      sign +
      magnitude(value)
        .digits.toString()
        .padStart(precision ?? 0, '0')
    );
  if (upper === 'X' && integral) {
    const digits = BigInt.asUintN(value.kind === 'int32' ? 32 : 64, BigInt(value.value))
      .toString(16)
      .padStart(precision ?? 0, '0');
    return upper === code ? digits.toUpperCase() : digits;
  }
  if (upper === 'G' || (upper === 'R' && floating)) {
    if (!precision && value.kind === 'decimal') return decimalText(value);
    const normal = value.kind === 'double' ? 15 : value.kind === 'single' ? 7 : integral ? 19 : 29;
    const extended = normal + 2;
    const places = upper === 'R' ? normal : precision || normal;
    const text =
      sign +
      general(magnitude(value, floating && places > normal ? extended : 0), places, expLetter);
    if (upper === 'R' && floating) {
      const parsed = Number(text);
      if ((value.kind === 'single' ? Math.fround(parsed) : parsed) !== value.value)
        return sign + general(magnitude(value, extended), extended, 'E');
    }
    return text;
  }
  if (upper === 'E') {
    const places = precision ?? 6;
    const normal = value.kind === 'single' ? 7 : 15;
    const { digits, exponent } = scientific(
      magnitude(value, places >= normal ? normal + 2 : 0),
      1,
      places,
    );
    const [whole, fraction] = fixed(digits, places);
    return (
      sign + whole + (fraction ? `.${fraction}` : '') + expLetter + exponentText(exponent, true, 3)
    );
  }
  if (!'CFNP'.includes(upper))
    return problem(`Invalid numeric format: ${code}. Use one such as '0.0'.`);
  const places = precision ?? 2;
  const mag = magnitude(value);
  const digits = rounded(mag, places + (upper === 'P' ? 2 : 0));
  const [whole, fraction] = fixed(digits, places);
  const body = (upper === 'F' ? whole : grouped(whole)) + (fraction ? `.${fraction}` : '');
  const negative = sign !== '' && digits !== 0n;
  if (upper === 'C') return negative ? `(¤${body})` : `¤${body}`;
  return (negative ? '-' : '') + body + (upper === 'P' ? ' %' : '');
}

interface Token {
  symbol: string;
  text: string;
}

/** The `;` sections of a custom pattern; text in quotes or after `\` has an empty `symbol`. */
export function writtenSections(pattern: string): Token[][] {
  const result: Token[][] = [];
  let section: Token[] = [];
  for (const [text] of pattern.matchAll(/"[^"]*"?|'[^']*'?|\\[\s\S]?|[Ee][+-]?0+|[\s\S]/g)) {
    const first = text[0] ?? '';
    if (first === ';') {
      result.push(section);
      if (result.length === 3) return result;
      section = [];
    } else if (first === '"' || first === "'") {
      section.push({
        symbol: '',
        text: text.slice(1, text.length > 1 && text.endsWith(first) ? -1 : undefined),
      });
    } else if (first === '\\') {
      section.push({ symbol: '', text: text.slice(1) });
    } else {
      section.push({ symbol: text, text });
    }
  }
  return [...result, section];
}

const placeholder = ({ symbol }: Token) => symbol === '0' || symbol === '#';
const exponentToken = ({ symbol }: Token) => /^[Ee][+-]?0+$/.test(symbol);

function customSection(value: Magnitude, tokens: Token[]) {
  const decimal = tokens.findIndex(({ symbol }) => symbol === '.');
  const split = decimal < 0 ? tokens.length : decimal;
  const integerTokens = tokens.slice(0, split);
  const wholeSlots = integerTokens.filter(placeholder);
  const fractionalSlots = tokens.slice(split).filter(placeholder);
  const firstZero = wholeSlots.findIndex(({ symbol }) => symbol === '0');
  const lastZero = fractionalSlots.findLastIndex(({ symbol }) => symbol === '0');
  const commaPositions = integerTokens.flatMap(({ symbol }, index) =>
    symbol === ',' ? [index] : [],
  );
  const firstWhole = integerTokens.findIndex(placeholder);
  const lastWhole = integerTokens.findLastIndex(placeholder);
  const scaling = lastWhole < 0 ? 0 : commaPositions.filter((index) => index > lastWhole).length;
  const grouping = commaPositions.some((index) => index > firstWhole && index < lastWhole);
  const exponentAt = tokens.findIndex(exponentToken);
  const scale =
    value.scale +
    3 * scaling -
    tokens.reduce((shift, { symbol }) => shift + (symbol === '%' ? 2 : symbol === '‰' ? 3 : 0), 0);
  const scaled = { ...value, scale };
  const places = fractionalSlots.length;
  const { digits, exponent } =
    exponentAt < 0
      ? { digits: rounded(scaled, places), exponent: 0 }
      : scientific(scaled, wholeSlots.length, places);
  const [integer, fraction] = fixed(digits, places);
  const minimum = firstZero < 0 ? 0 : wholeSlots.length - firstZero;
  const whole = (integer === '0' ? '' : integer).padStart(minimum, '0');
  const tail = fraction.replace(/0+$/, '').padEnd(lastZero + 1, '0');
  let wholeIndex = 0;
  let fractionalIndex = 0;
  let consumed = 0;
  const wholeChunk = (count: number) => {
    let chunk = '';
    while (count-- > 0) {
      if (grouping && consumed > 0 && (whole.length - consumed) % 3 === 0) chunk += ',';
      chunk += whole.charAt(consumed++);
    }
    return chunk;
  };
  const extra = whole.length - wholeSlots.length;
  const text = tokens
    .map(({ symbol, text }, index) => {
      if (index === exponentAt) {
        return (
          text.charAt(0) +
          exponentText(
            exponent,
            text.includes('+'),
            Math.min(10, text.replace(/^[Ee][+-]?/, '').length),
          )
        );
      }
      if (symbol === '.') {
        if (index !== decimal) return '';
        return (wholeSlots.length === 0 ? wholeChunk(whole.length) : '') + (tail ? '.' : '');
      }
      if (symbol === ',') return '';
      if (symbol !== '0' && symbol !== '#') return text;
      if (index > split) return tail.charAt(fractionalIndex++);
      const indexInWhole = extra + wholeIndex++;
      return indexInWhole < 0 ? '' : wholeChunk(consumed === 0 ? indexInWhole + 1 : 1);
    })
    .join('');
  return { text, zero: digits === 0n };
}

export function formatNumber(value: NumericValue, pattern: string) {
  if ((value.kind === 'double' || value.kind === 'single') && !Number.isFinite(value.value))
    return String(value.value);
  if (!pattern) return standard(value, 'G', undefined);
  const spec = /^([a-z])([0-9]*)$/i.exec(pattern);
  const code = spec?.[1];
  const precision = spec?.[2];
  if (code && Number(precision) <= 99)
    return standard(value, code, precision ? Number(precision) : undefined);
  const mag = magnitude(value);
  const [positive = [], negative, zero] = writtenSections(pattern);
  if (mag.digits === 0n) return customSection(mag, zero?.length ? zero : positive).text;
  const minus = isNegative(value);
  const useNegative = minus && Boolean(negative?.length);
  const rendered = customSection(mag, useNegative && negative ? negative : positive);
  if (rendered.zero && (zero?.length || useNegative)) {
    return customSection({ digits: 0n, scale: 0 }, zero?.length ? zero : positive).text;
  }
  return minus && !useNegative && rendered.text && !(rendered.zero && value.kind === 'single')
    ? `-${rendered.text}`
    : rendered.text;
}

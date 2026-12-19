import type { DecimalValue } from './values';

const limit = (1n << 96n) - 1n;

function magnitude(value: bigint): bigint {
  return value < 0n ? -value : value;
}

export function quotientToEven(numerator: bigint, denominator: bigint): bigint {
  const quotient = numerator / denominator;
  const twiceRemainder = 2n * magnitude(numerator % denominator);
  const divisor = magnitude(denominator);
  if (twiceRemainder < divisor || (twiceRemainder === divisor && quotient % 2n === 0n)) {
    return quotient;
  }
  return quotient + (numerator < 0n === denominator < 0n ? 1n : -1n);
}

export function fitDecimal(coefficient: bigint, scale: number): DecimalValue | undefined {
  for (let resultScale = Math.min(scale, 28); resultScale >= 0; resultScale--) {
    const value = quotientToEven(coefficient, 10n ** BigInt(scale - resultScale));
    if (magnitude(value) <= limit)
      return { kind: 'decimal', coefficient: value, scale: resultScale };
  }
}

export function decimalText(value: DecimalValue): string {
  const digits = magnitude(value.coefficient)
    .toString()
    .padStart(value.scale + 1, '0');
  const sign = value.coefficient < 0n ? '-' : '';
  if (value.scale === 0) return sign + digits;
  return `${sign}${digits.slice(0, -value.scale)}.${digits.slice(-value.scale)}`;
}

export function parseDecimal(text: string): DecimalValue | undefined {
  const match =
    /^(?<leading>[+-])?(?:(?<whole>\d[\d,]*)(?:\.(?<fraction>\d*))?|\.(?<onlyFraction>\d+))\s*(?<trailing>[+-])?$/.exec(
      text.trim(),
    );
  const parts = match?.groups;
  if (!parts || (parts.leading && parts.trailing)) return undefined;
  const negative = parts.leading === '-' || parts.trailing === '-';
  const whole = (parts.whole ?? '').replaceAll(',', '').replace(/^0+/, '');
  if (whole.length > 29) return undefined;
  const fraction = parts.fraction ?? parts.onlyFraction ?? '';
  const significantFraction = fraction.slice(0, 29);
  const stickyDigit = /[1-9]/.test(fraction.slice(29)) ? '1' : '';
  const digits = whole + significantFraction + stickyDigit;
  return fitDecimal(
    BigInt((negative ? '-' : '') + (digits || '0')),
    significantFraction.length + stickyDigit.length,
  );
}

export function floatingDecimal(value: number, precision: number): DecimalValue | undefined {
  if (!Number.isFinite(value) || Math.abs(value) >= 2 ** 96) return undefined;
  const [mantissa = '0', exponent = '0'] = value.toExponential(precision - 1).split('e');
  const digits = mantissa.replace('.', '').replace(/0+$/, '');
  if (!digits || digits === '-') return fitDecimal(0n, 0);
  const scale = digits.replace('-', '').length - 1 - Number(exponent);
  if (scale < 0) return fitDecimal(BigInt(digits) * 10n ** BigInt(-scale), 0);
  return fitDecimal(BigInt(digits), scale);
}

export function alignDecimals(a: DecimalValue, b: DecimalValue) {
  const scale = Math.max(a.scale, b.scale);
  return {
    x: a.coefficient * 10n ** BigInt(scale - a.scale),
    y: b.coefficient * 10n ** BigInt(scale - b.scale),
    scale,
  };
}

export function divideDecimal(a: DecimalValue, b: DecimalValue): DecimalValue | undefined {
  for (let scale = 28; scale >= 0; scale--) {
    const value = quotientToEven(
      a.coefficient * 10n ** BigInt(b.scale + scale),
      b.coefficient * 10n ** BigInt(a.scale),
    );
    if (magnitude(value) > limit) continue;
    const preferred = Math.max(0, a.scale - b.scale);
    let normalized = value;
    let resultScale = scale;
    while (resultScale > preferred && normalized % 10n === 0n) {
      normalized /= 10n;
      resultScale--;
    }
    return { kind: 'decimal', coefficient: normalized, scale: resultScale };
  }
}

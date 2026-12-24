const TOKEN = /\s*(\d+(?:\.\d*)?|\.\d+|[-+*/()])/y;

/**
 * The value of a sum typed in a number field: `+ - * /` and brackets, with a dot or a comma before
 * the decimals. Undefined for anything else and for a result that is not finite.
 */
export function evaluateMaths(text: string): number | undefined {
  const source = text.replaceAll(',', '.').trim();
  const tokens: string[] = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < source.length) {
    const token = TOKEN.exec(source)?.[1];
    if (token === undefined) return undefined;
    tokens.push(token);
  }
  let next = 0;
  const take = (...wanted: string[]): string | undefined => {
    const token = tokens[next];
    if (token === undefined || !wanted.includes(token)) return undefined;
    next++;
    return token;
  };
  // NaN marks what is not a sum; it survives every operation.
  const sum = (): number => {
    let value = product();
    for (let operator = take('+', '-'); operator !== undefined; operator = take('+', '-')) {
      const right = product();
      value = operator === '+' ? value + right : value - right;
    }
    return value;
  };
  const product = (): number => {
    let value = factor();
    for (let operator = take('*', '/'); operator !== undefined; operator = take('*', '/')) {
      const right = factor();
      value = operator === '*' ? value * right : value / right;
    }
    return value;
  };
  const factor = (): number => {
    if (take('-') !== undefined) return -factor();
    if (take('+') !== undefined) return factor();
    if (take('(') !== undefined) {
      const value = sum();
      return take(')') === undefined ? NaN : value;
    }
    const token = tokens[next++];
    return token === undefined || !/\d/.test(token) ? NaN : Number(token);
  };
  const value = sum();
  // 15 digits, so that 0.1 + 0.2 reads 0.3.
  return next === tokens.length && Number.isFinite(value)
    ? Number(value.toPrecision(15))
    : undefined;
}

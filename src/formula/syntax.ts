export type BinaryOperator =
  | 'or'
  | 'and'
  | '|'
  | '^'
  | '&'
  | '='
  | '!='
  | '<'
  | '<='
  | '>'
  | '>='
  | '<<'
  | '>>'
  | '+'
  | '-'
  | '*'
  | '/'
  | '%';

export type UnaryOperator = '!' | '-' | '~';

export type Leaf =
  | { kind: 'integer' | 'decimal' | 'date'; text: string; position: number }
  | { kind: 'boolean'; value: boolean; position: number }
  | { kind: 'string'; value: string; position: number }
  | { kind: 'parameter'; name: string; position: number };

export interface ArgumentRange {
  start: number;
  end: number;
}

export type FormulaNode =
  | Leaf
  | {
      kind: 'call';
      name: string;
      args: FormulaNode[];
      argumentRanges: ArgumentRange[];
      position: number;
    }
  | { kind: 'unary'; operator: UnaryOperator; operand: FormulaNode; position: number }
  | {
      kind: 'binary';
      operator: BinaryOperator;
      left: FormulaNode;
      right: FormulaNode;
      position: number;
    }
  | {
      kind: 'conditional';
      condition: FormulaNode;
      whenTrue: FormulaNode;
      whenFalse: FormulaNode;
      position: number;
    };

export interface FormulaError {
  message: string;
  position: number;
}

export interface ParsedFormula {
  tree: FormulaNode;
  source: string;
}

export type ParseResult = ParsedFormula | { error: FormulaError };

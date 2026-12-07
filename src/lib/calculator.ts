import { parseCents } from './money';

export type CalculatorOperator = '+' | '-' | '×' | '÷';

const OPERATORS = new Set<string>(['+', '-', '×', '÷', '*', '/']);

function normalizeOperator(ch: string): string {
  if (ch === '*') return '×';
  if (ch === '/') return '÷';
  return ch;
}

/**
 * Pure arithmetic expression evaluator without `eval()`.
 *
 * Uses a two-pass / recursive-descent parser respecting standard precedence
 * (`×` and `÷` before `+` and `-`), unary leading `-`, and decimal numbers.
 * Returns a finite number, or throws on syntax errors / division by zero.
 */
export function evaluateExpression(rawInput: string): number {
  const input = rawInput.replace(/\s+/g, '').replace(/\*/g, '×').replace(/\//g, '÷');
  if (!input) {
    throw new Error('Empty expression');
  }

  let pos = 0;

  function peek(): string {
    return input[pos] ?? '';
  }

  function consume(): string {
    const ch = input[pos] ?? '';
    pos += 1;
    return ch;
  }

  function parseNumber(): number {
    let sign = 1;
    if (peek() === '-') {
      consume();
      sign = -1;
    } else if (peek() === '+') {
      consume();
    }

    const start = pos;
    let sawDigit = false;
    let sawDot = false;
    while (pos < input.length) {
      const ch = peek();
      if (ch >= '0' && ch <= '9') {
        sawDigit = true;
        consume();
      } else if (ch === '.' && !sawDot) {
        sawDot = true;
        consume();
      } else {
        break;
      }
    }

    if (!sawDigit) {
      throw new Error(`Expected number at position ${start}`);
    }

    const num = Number(input.slice(start, pos));
    if (!Number.isFinite(num)) {
      throw new Error('Result is not finite');
    }
    return sign * num;
  }

  function parseTerm(): number {
    let left = parseNumber();
    while (peek() === '×' || peek() === '÷') {
      const op = consume();
      const right = parseNumber();
      if (op === '×') {
        left = left * right;
      } else {
        if (right === 0) {
          throw new Error('Cannot divide by zero');
        }
        left = left / right;
      }
      if (!Number.isFinite(left)) {
        throw new Error('Result overflow');
      }
    }
    return left;
  }

  function parseExpression(): number {
    let left = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
      if (!Number.isFinite(left)) {
        throw new Error('Result overflow');
      }
    }
    return left;
  }

  const value = parseExpression();
  if (pos !== input.length) {
    throw new Error(`Unexpected token "${peek()}" at position ${pos}`);
  }
  return value;
}

/**
 * Evaluate an expression and convert to integer cents (rounded to nearest cent
 * via fixed-2 decimal formatting, then parsed without float drift).
 */
export function evaluateToCents(rawInput: string): number {
  const value = evaluateExpression(rawInput);
  if (!Number.isFinite(value)) {
    throw new Error('Invalid amount');
  }
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  // Format with 2 decimals so parseCents enforces safe-integer bounds consistently.
  const fixed = Object.is(rounded, -0) ? '0.00' : rounded.toFixed(2);
  return parseCents(fixed);
}

/**
 * Format a numeric result cleanly for display inside the calculator input
 * (up to 2 decimal places when fractional, stripping trailing `.00`).
 */
export function formatCalculatorValue(value: number): string {
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  const normalized = Object.is(rounded, -0) ? 0 : rounded;
  if (Number.isInteger(normalized)) {
    return String(normalized);
  }
  return normalized.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

/** Pure keypad input reducer for building valid arithmetic expressions. */
export function applyCalculatorKey(expression: string, key: string): string {
  const normalizedKey = normalizeOperator(key);

  if (normalizedKey === 'C') {
    return '0';
  }

  if (normalizedKey === '⌫') {
    if (expression.length <= 1) return '0';
    const next = expression.slice(0, -1);
    return next === '-' || next === '' ? '0' : next;
  }

  if (normalizedKey === '=') {
    try {
      const result = evaluateExpression(expression);
      return formatCalculatorValue(result);
    } catch {
      return expression;
    }
  }

  if (OPERATORS.has(normalizedKey)) {
    const trimmed = expression.trim();
    const lastChar = trimmed[trimmed.length - 1] ?? '';
    if (trimmed === '' || trimmed === '0') {
      return normalizedKey === '-' ? '-' : `0${normalizedKey}`;
    }
    if (OPERATORS.has(lastChar)) {
      if (trimmed === '-' && normalizedKey !== '-') return trimmed;
      return trimmed.slice(0, -1) + normalizedKey;
    }
    if (lastChar === '.') {
      return `${trimmed}0${normalizedKey}`;
    }
    return `${trimmed}${normalizedKey}`;
  }

  if (normalizedKey === '.') {
    // Prevent multiple decimals in the current operand
    const segments = expression.split(/[+\-×÷]/);
    const currentOperand = segments[segments.length - 1] ?? '';
    if (currentOperand.includes('.')) {
      return expression;
    }
    const lastChar = expression[expression.length - 1] ?? '';
    if (lastChar === '' || OPERATORS.has(lastChar)) {
      return `${expression}0.`;
    }
    return `${expression}.`;
  }

  if (/^\d$/.test(normalizedKey)) {
    if (expression === '0') {
      return normalizedKey;
    }
    // Limit fractional precision of the active operand to 2 decimal places when not mid-formula,
    // wait: allow >2 digits if user is typing intermediate operands? Actually 2 digits max per operand
    // isn't required for division like 100/3, but preventing leading zeros like 007 is clean.
    const segments = expression.split(/[+\-×÷]/);
    const currentOperand = segments[segments.length - 1] ?? '';
    if (currentOperand === '0') {
      return expression.slice(0, -1) + normalizedKey;
    }
    return `${expression}${normalizedKey}`;
  }

  return expression;
}

export function hasPendingOperator(expression: string): boolean {
  // Ignore a leading unary minus
  const body = expression.startsWith('-') ? expression.slice(1) : expression;
  return /[+\-×÷]/.test(body);
}

/**
 * SMART CALCULATOR - Pure Mathematical Expression Engine
 * Supports arithmetic (+, -, ×, ÷), percentages, decimals, parentheses,
 * unary +/-, square root (√), power (^ / ²), and trigonometric functions (sin, cos, tan)
 * in DEG or RAD mode without using eval().
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SmartCalculatorEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CONSTANTS = {
    'π': Math.PI,
    'e': Math.E
  };

  var FUNCTIONS = {
    'sin': true,
    'cos': true,
    'tan': true,
    '√': true,
    'sqrt': true
  };

  /**
   * Clean floating-point noise such as 0.1 + 0.2 = 0.30000000000000004
   * or sin(180 deg) = 1.2246467991473532e-16.
   */
  function normalizeNumber(value) {
    if (!Number.isFinite(value)) {
      return value;
    }
    if (Math.abs(value) < 1e-14) {
      return 0;
    }
    return Number(value.toPrecision(12));
  }

  /**
   * Format a numeric result cleanly for display.
   */
  function formatResult(value) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return 'Error';
    }
    var cleaned = normalizeNumber(value);
    if (Object.is(cleaned, -0)) {
      cleaned = 0;
    }
    var abs = Math.abs(cleaned);
    if (abs !== 0 && (abs >= 1e12 || abs < 1e-9)) {
      return cleaned.toExponential(6).replace(/\.?0+e/, 'e');
    }
    // Format with up to 10 decimal places, stripping trailing zeros, and grouping integer part
    var str = String(cleaned);
    if (str.indexOf('e') !== -1 || str.indexOf('E') !== -1) {
      return str;
    }
    var parts = str.split('.');
    var intPart = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return parts.length > 1 ? intPart + '.' + parts[1] : intPart;
  }

  /**
   * Tokenize an expression string into structured tokens.
   */
  function tokenize(expr) {
    var tokens = [];
    var i = 0;
    var len = expr.length;

    while (i < len) {
      var ch = expr[i];

      if (ch === ' ' || ch === '\t' || ch === '\n') {
        i++;
        continue;
      }

      // Numbers (including decimals like .5 or 12.34)
      if ((ch >= '0' && ch <= '9') || ch === '.') {
        var numStr = '';
        var dotCount = 0;
        while (i < len && ((expr[i] >= '0' && expr[i] <= '9') || expr[i] === '.')) {
          if (expr[i] === '.') {
            dotCount++;
            if (dotCount > 1) {
              throw new Error('Invalid decimal format');
            }
          }
          numStr += expr[i];
          i++;
        }
        if (numStr === '.') {
          throw new Error('Invalid number');
        }
        // Scientific notation in reused results like 1.5e+12 or 1e-10
        if (i < len && (expr[i] === 'e' || expr[i] === 'E') && (i + 1 < len) &&
            ((expr[i + 1] >= '0' && expr[i + 1] <= '9') || expr[i + 1] === '+' || expr[i + 1] === '-')) {
          var expStr = expr[i];
          i++;
          if (expr[i] === '+' || expr[i] === '-') {
            expStr += expr[i];
            i++;
          }
          var expDigits = '';
          while (i < len && expr[i] >= '0' && expr[i] <= '9') {
            expDigits += expr[i];
            i++;
          }
          if (!expDigits) {
            throw new Error('Invalid exponent');
          }
          numStr += expStr + expDigits;
        }
        tokens.push({ type: 'number', value: parseFloat(numStr) });
        continue;
      }

      // Unicode operators & symbols normalization
      if (ch === '×' || ch === '*') {
        tokens.push({ type: 'op', value: '*' });
        i++;
        continue;
      }
      if (ch === '÷' || ch === '/') {
        tokens.push({ type: 'op', value: '/' });
        i++;
        continue;
      }
      if (ch === '−' || ch === '-') {
        tokens.push({ type: 'op', value: '-' });
        i++;
        continue;
      }
      if (ch === '+' || ch === '^') {
        tokens.push({ type: 'op', value: ch });
        i++;
        continue;
      }
      if (ch === '²') {
        tokens.push({ type: 'postfix', value: '^2' });
        i++;
        continue;
      }
      if (ch === '%') {
        tokens.push({ type: 'postfix', value: '%' });
        i++;
        continue;
      }
      if (ch === '(' || ch === ')') {
        tokens.push({ type: 'paren', value: ch });
        i++;
        continue;
      }
      if (ch === '√') {
        tokens.push({ type: 'func', value: '√' });
        i++;
        continue;
      }
      if (ch === 'π') {
        tokens.push({ type: 'number', value: CONSTANTS['π'] });
        i++;
        continue;
      }

      // Alphabetic identifiers (sin, cos, tan, sqrt, e, pi)
      if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z')) {
        var ident = '';
        while (i < len && ((expr[i] >= 'a' && expr[i] <= 'z') || (expr[i] >= 'A' && expr[i] <= 'Z'))) {
          ident += expr[i].toLowerCase();
          i++;
        }
        if (FUNCTIONS[ident]) {
          tokens.push({ type: 'func', value: ident });
        } else if (ident === 'pi') {
          tokens.push({ type: 'number', value: CONSTANTS['π'] });
        } else if (ident === 'e') {
          tokens.push({ type: 'number', value: CONSTANTS['e'] });
        } else {
          throw new Error('Unknown identifier: ' + ident);
        }
        continue;
      }

      throw new Error('Unexpected character: ' + ch);
    }

    return insertImplicitMultiplication(tokens);
  }

  /**
   * Insert implicit '*' tokens where mathematically standard:
   * e.g. 2(3) -> 2*(3), (2)(3) -> (2)*(3), 2sin(30) -> 2*sin(30), 2√(9) -> 2*√(9), 5%2 -> 5%*2
   */
  function insertImplicitMultiplication(tokens) {
    var result = [];
    for (var i = 0; i < tokens.length; i++) {
      var prev = result.length > 0 ? result[result.length - 1] : null;
      var curr = tokens[i];

      if (prev) {
        var prevCanMultiply =
          prev.type === 'number' ||
          prev.type === 'postfix' ||
          (prev.type === 'paren' && prev.value === ')');
        var currCanMultiply =
          curr.type === 'number' ||
          curr.type === 'func' ||
          (curr.type === 'paren' && curr.value === '(');

        if (prevCanMultiply && currCanMultiply) {
          result.push({ type: 'op', value: '*' });
        }
      }
      result.push(curr);
    }
    return result;
  }

  /**
   * Auto-balance unclosed left parentheses if user presses '=' before closing them.
   */
  function balanceParentheses(tokens) {
    var depth = 0;
    for (var i = 0; i < tokens.length; i++) {
      if (tokens[i].type === 'paren') {
        if (tokens[i].value === '(') depth++;
        else depth--;
      }
      if (depth < 0) {
        throw new Error('Mismatched parentheses');
      }
    }
    var balanced = tokens.slice();
    while (depth > 0) {
      balanced.push({ type: 'paren', value: ')' });
      depth--;
    }
    return balanced;
  }

  /**
   * Recursive-descent parser & evaluator.
   * Grammar:
   *   Expr       -> Term (('+' | '-') Term)*
   *                 (with smart percentage: A + B% => A + A*(B/100), A - B% => A - A*(B/100))
   *   Term       -> Power (('*' | '/') Power)*
   *   Power      -> Unary ('^' Power)?   (right-associative)
   *   Unary      -> ('+' | '-') Unary | Postfix
   *   Postfix    -> Primary ('%' | '^2')*
   *   Primary    -> Number | '(' Expr ')' | Func Unary
   */
  function evaluate(expression, options) {
    var angleMode = (options && options.angleMode) || 'DEG';
    if (!expression || !String(expression).trim()) {
      return 0;
    }

    var cleanExpr = String(expression).replace(/,/g, '');
    var tokens = balanceParentheses(tokenize(cleanExpr));
    if (tokens.length === 0) {
      return 0;
    }

    var pos = 0;

    function peek() {
      return pos < tokens.length ? tokens[pos] : null;
    }

    function consume() {
      return tokens[pos++];
    }

    function toRadians(deg) {
      return (deg * Math.PI) / 180;
    }

    function applyFunction(name, arg) {
      if (name === '√' || name === 'sqrt') {
        if (arg < 0) {
          throw new Error('Invalid input');
        }
        return Math.sqrt(arg);
      }
      var rad = angleMode === 'DEG' ? toRadians(arg) : arg;
      if (name === 'sin') {
        return normalizeNumber(Math.sin(rad));
      }
      if (name === 'cos') {
        return normalizeNumber(Math.cos(rad));
      }
      if (name === 'tan') {
        var cosVal = normalizeNumber(Math.cos(rad));
        if (cosVal === 0) {
          throw new Error('Undefined');
        }
        return normalizeNumber(Math.tan(rad));
      }
      throw new Error('Unknown function: ' + name);
    }

    function parseExpr() {
      var left = parseTerm();

      while (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
        var op = consume().value;
        var rightNode = parseTermWithMeta();
        var rightVal = rightNode.value;

        // Smart calculator percentage for + and -: 200 + 10% = 220, 200 - 10% = 180
        if (rightNode.isDirectPercent) {
          rightVal = left * rightVal;
        }

        if (op === '+') {
          left = normalizeNumber(left + rightVal);
        } else {
          left = normalizeNumber(left - rightVal);
        }
      }
      return left;
    }

    function parseTermWithMeta() {
      var firstMeta = parseUnaryWithMeta();
      var acc = firstMeta.value;
      var isDirectPercent = firstMeta.isDirectPercent;

      while (peek() && peek().type === 'op' && (peek().value === '*' || peek().value === '/')) {
        isDirectPercent = false;
        var op = consume().value;
        var right = parseUnaryWithMeta().value;
        if (op === '*') {
          acc = normalizeNumber(acc * right);
        } else {
          if (right === 0) {
            throw new Error('Cannot divide by zero');
          }
          acc = normalizeNumber(acc / right);
        }
      }
      return { value: acc, isDirectPercent: isDirectPercent };
    }

    function parseTerm() {
      return parseTermWithMeta().value;
    }

    function parsePowerWithMeta() {
      var baseMeta = parsePostfixWithMeta();
      if (peek() && peek().type === 'op' && peek().value === '^') {
        consume();
        var exp = parseUnaryWithMeta().value;
        var powered = Math.pow(baseMeta.value, exp);
        if (!Number.isFinite(powered)) {
          throw new Error('Math error');
        }
        return { value: normalizeNumber(powered), isDirectPercent: false };
      }
      return baseMeta;
    }

    function parseUnaryWithMeta() {
      var t = peek();
      if (t && t.type === 'op' && (t.value === '+' || t.value === '-')) {
        consume();
        var inner = parseUnaryWithMeta();
        return {
          value: t.value === '-' ? normalizeNumber(-inner.value) : inner.value,
          isDirectPercent: inner.isDirectPercent
        };
      }
      return parsePowerWithMeta();
    }

    function parsePostfixWithMeta() {
      var val = parsePrimary();
      var isDirectPercent = false;

      while (peek() && peek().type === 'postfix') {
        var post = consume();
        if (post.value === '%') {
          val = normalizeNumber(val / 100);
          isDirectPercent = true;
        } else if (post.value === '^2') {
          val = normalizeNumber(Math.pow(val, 2));
          isDirectPercent = false;
        }
      }
      return { value: val, isDirectPercent: isDirectPercent };
    }

    function parsePrimary() {
      var t = peek();
      if (!t) {
        throw new Error('Incomplete expression');
      }

      if (t.type === 'number') {
        consume();
        return t.value;
      }

      if (t.type === 'func') {
        consume();
        // Allow both sin(30) and sin 30 / √9
        var arg;
        if (peek() && peek().type === 'paren' && peek().value === '(') {
          consume();
          arg = parseExpr();
          if (!peek() || peek().type !== 'paren' || peek().value !== ')') {
            throw new Error('Missing closing parenthesis');
          }
          consume();
        } else {
          arg = parseUnaryWithMeta().value;
        }
        return applyFunction(t.value, arg);
      }

      if (t.type === 'paren' && t.value === '(') {
        consume();
        var inner = parseExpr();
        if (!peek() || peek().type !== 'paren' || peek().value !== ')') {
          throw new Error('Missing closing parenthesis');
        }
        consume();
        return inner;
      }

      throw new Error('Unexpected token');
    }

    var finalResult = parseExpr();
    if (pos < tokens.length) {
      throw new Error('Unexpected trailing input');
    }
    if (!Number.isFinite(finalResult)) {
      throw new Error('Math error');
    }
    return normalizeNumber(finalResult);
  }

  return {
    evaluate: evaluate,
    formatResult: formatResult,
    normalizeNumber: normalizeNumber,
    tokenize: tokenize
  };
});

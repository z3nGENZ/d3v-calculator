'use strict';
/* D3V Calculator — safe mathematical expression engine.
   Hand-written tokenizer + recursive-descent parser. Never uses eval(). */
(function (global) {
  function CalcError(msg) { const e = new Error(msg); e.isCalcError = true; return e; }

  /* Lanczos approximation of the Gamma function (for non-integer factorials) */
  function gamma(z) {
    const p = [0.99999999999980993, 676.5203681218851, -1259.1392167224028,
      771.32342877765313, -176.61502916214059, 12.507343278686905,
      -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z));
    z -= 1;
    let x = p[0];
    for (let i = 1; i < 9; i++) x += p[i] / (z + i);
    const t = z + 7.5;
    return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x;
  }

  function factorial(x) {
    if (Number.isInteger(x)) {
      if (x < 0) throw CalcError('Factorial of a negative number');
      if (x > 170) throw CalcError('Overflow');
      let r = 1;
      for (let i = 2; i <= x; i++) r *= i;
      return r;
    }
    const r = gamma(x + 1);
    if (!Number.isFinite(r)) throw CalcError('Overflow');
    return r;
  }

  const CONSTANTS = { pi: Math.PI, e: Math.E };

  function makeFunctions(angleMode) {
    const deg = angleMode === 'deg';
    const toRad = a => (deg ? a * Math.PI / 180 : a);
    const toDeg = a => (deg ? a * 180 / Math.PI : a);
    return {
      sin: a => Math.sin(toRad(a)),
      cos: a => Math.cos(toRad(a)),
      tan: a => {
        const r = Math.tan(toRad(a));
        if (!Number.isFinite(r) || Math.abs(r) > 1e15) throw CalcError('Undefined result');
        return r;
      },
      asin: a => { if (a < -1 || a > 1) throw CalcError('Out of domain'); return toDeg(Math.asin(a)); },
      acos: a => { if (a < -1 || a > 1) throw CalcError('Out of domain'); return toDeg(Math.acos(a)); },
      atan: a => toDeg(Math.atan(a)),
      ln: a => { if (a <= 0) throw CalcError('ln of a non-positive number'); return Math.log(a); },
      log: a => { if (a <= 0) throw CalcError('log of a non-positive number'); return Math.log10(a); },
      sqrt: a => { if (a < 0) throw CalcError('Square root of a negative number'); return Math.sqrt(a); },
      cbrt: a => Math.cbrt(a),
      abs: a => Math.abs(a)
    };
  }

  function tokenize(src) {
    const tokens = [];
    let i = 0;
    while (i < src.length) {
      const c = src[i];
      if (c === ' ' || c === '\t' || c === '\n') { i++; continue; }
      if (/[0-9.]/.test(c)) {
        let j = i, dots = 0;
        while (j < src.length && /[0-9.]/.test(src[j])) { if (src[j] === '.') dots++; j++; }
        const text = src.slice(i, j);
        if (dots > 1 || text === '.') throw CalcError('Invalid number: ' + text);
        tokens.push({ type: 'num', value: parseFloat(text) });
        i = j; continue;
      }
      if (/[a-zA-Z]/.test(c)) {
        let j = i;
        while (j < src.length && /[a-zA-Z]/.test(src[j])) j++;
        tokens.push({ type: 'ident', value: src.slice(i, j).toLowerCase() });
        i = j; continue;
      }
      if ('+-*/^%!(),'.includes(c)) { tokens.push({ type: 'op', value: c }); i++; continue; }
      throw CalcError('Unexpected character: ' + c);
    }
    return tokens;
  }

  function evaluate(src, angleMode) {
    if (!src || !src.trim()) throw CalcError('Empty expression');
    const fns = makeFunctions(angleMode || 'deg');
    const tokens = tokenize(src);
    let pos = 0;

    const peek = () => tokens[pos];
    const next = () => tokens[pos++];
    const isOp = (t, v) => t && t.type === 'op' && t.value === v;

    function parseExpression() {
      let v = parseTerm();
      while (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
        const op = next().value;
        const rhs = parseTerm();
        v = op === '+' ? v + rhs : v - rhs;
      }
      return v;
    }

    function parseTerm() {
      let v = parsePower();
      for (;;) {
        const t = peek();
        if (isOp(t, '*')) { next(); v = v * parsePower(); }
        else if (isOp(t, '/')) {
          next();
          const d = parsePower();
          if (d === 0) throw CalcError('Division by zero');
          v = v / d;
        } else if (t && t.type === 'ident' && t.value === 'mod') {
          next();
          const d = parsePower();
          if (d === 0) throw CalcError('Modulo by zero');
          v = v % d;
        } else if (t && (t.type === 'num' || t.type === 'ident' || isOp(t, '('))) {
          v = v * parsePower(); /* implicit multiplication, e.g. 2(3+1), 2pi */
        } else break;
      }
      return v;
    }

    function parsePower() {
      const base = parsePostfix();
      if (isOp(peek(), '^')) {
        next();
        const exp = parsePower(); /* right-associative */
        const r = Math.pow(base, exp);
        if (Number.isNaN(r)) throw CalcError('Undefined result');
        return r;
      }
      return base;
    }

    function parsePostfix() {
      let v = parseUnary();
      for (;;) {
        if (isOp(peek(), '!')) { next(); v = factorial(v); }
        else if (isOp(peek(), '%')) { next(); v = v / 100; }
        else break;
      }
      return v;
    }

    function parseUnary() {
      if (isOp(peek(), '-')) { next(); return -parseUnary(); }
      if (isOp(peek(), '+')) { next(); return parseUnary(); }
      return parsePrimary();
    }

    function parsePrimary() {
      const t = next();
      if (!t) throw CalcError('Unexpected end of expression');
      if (t.type === 'num') return t.value;
      if (isOp(t, '(')) {
        const v = parseExpression();
        if (!isOp(next(), ')')) throw CalcError('Missing closing bracket');
        return v;
      }
      if (t.type === 'ident') {
        if (Object.prototype.hasOwnProperty.call(CONSTANTS, t.value)) return CONSTANTS[t.value];
        const fn = fns[t.value];
        if (fn) {
          if (!isOp(next(), '(')) throw CalcError('Expected ( after ' + t.value);
          const arg = parseExpression();
          if (!isOp(next(), ')')) throw CalcError('Missing closing bracket');
          return fn(arg);
        }
        throw CalcError('Unknown name: ' + t.value);
      }
      throw CalcError('Unexpected token: ' + t.value);
    }

    const result = parseExpression();
    if (pos < tokens.length) throw CalcError('Unexpected extra input');
    if (typeof result !== 'number' || Number.isNaN(result)) throw CalcError('Undefined result');
    if (!Number.isFinite(result)) throw CalcError('Overflow');
    return result;
  }

  /* Format a result: configurable significant precision, trailing zeros trimmed,
     thousands separators for readability, scientific notation for extremes. */
  function formatResult(value, precision) {
    const p = precision || 10;
    if (value === 0) return '0';
    const abs = Math.abs(value);
    let s;
    if (abs >= 1e15 || abs < 1e-9) {
      s = value.toExponential(p - 1).replace(/(\.\d*?)0+e/, '$1e').replace(/\.e/, 'e');
    } else {
      s = String(parseFloat(value.toPrecision(p)));
    }
    if (s.includes('e')) return s;
    const neg = s.startsWith('-');
    const body = neg ? s.slice(1) : s;
    const parts = body.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + parts.join('.');
  }

  const api = { evaluate, formatResult, CalcError };
  global.D3VCalc = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

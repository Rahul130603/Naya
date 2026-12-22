import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluatePasswordStrength } from '../src/lib/passwordStrength.js';

test('evaluatePasswordStrength scores empty, short, weak, fair, good, and strong passwords', () => {
  assert.equal(evaluatePasswordStrength('').score, 0);
  assert.equal(evaluatePasswordStrength('').label, '');

  const short = evaluatePasswordStrength('abc12');
  assert.equal(short.score, 0);
  assert.match(short.label, /Too short/i);

  const weak = evaluatePasswordStrength('abcdef');
  assert.equal(weak.score, 1);
  assert.equal(weak.label, 'Weak');

  const fair = evaluatePasswordStrength('abcdef12');
  assert.equal(fair.score, 2);
  assert.equal(fair.label, 'Fair');

  const good = evaluatePasswordStrength('Abcdef12');
  assert.equal(good.score, 3);
  assert.equal(good.label, 'Good');
  assert.equal(good.checks.minLength, true);
  assert.equal(good.checks.hasLowerAndUpper, true);
  assert.equal(good.checks.hasNumber, true);
  assert.equal(good.checks.hasSymbol, false);

  const strong = evaluatePasswordStrength('Naya@2026Secure');
  assert.equal(strong.score, 4);
  assert.equal(strong.label, 'Strong');
  assert.deepEqual(strong.checks, {
    minLength: true,
    hasLowerAndUpper: true,
    hasNumber: true,
    hasSymbol: true,
  });
});

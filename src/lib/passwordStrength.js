/**
 * Evaluates password complexity for registration UI strength feedback.
 */
export function evaluatePasswordStrength(rawPassword) {
  const password = String(rawPassword || '');
  const checks = {
    minLength: password.length >= 8,
    hasLowerAndUpper: /[a-z]/.test(password) && /[A-Z]/.test(password),
    hasNumber: /\d/.test(password),
    hasSymbol: /[^A-Za-z0-9]/.test(password),
  };

  if (!password) {
    return { score: 0, label: '', tone: 'slate', checks };
  }

  if (password.length < 6) {
    return { score: 0, label: 'Too short (min 6 chars)', tone: 'rose', checks };
  }

  const passedCount = Object.values(checks).filter(Boolean).length;
  if (password.length >= 10 && passedCount === 4) {
    return { score: 4, label: 'Strong', tone: 'emerald', checks };
  }
  if (passedCount >= 3 && checks.minLength) {
    return { score: 3, label: 'Good', tone: 'blue', checks };
  }
  if (passedCount >= 2) {
    return { score: 2, label: 'Fair', tone: 'amber', checks };
  }
  return { score: 1, label: 'Weak', tone: 'rose', checks };
}

type Level = 'info' | 'warn' | 'error';

const REDACT_KEYS = /password|token|secret|authorization|cookie|content|reason|email|phone|api[_-]?key|credential|database[_-]?url|connection[_-]?string/i;

function redactText(value: string) {
  // Also remove configured values when providers echo them under a generic error/message field.
  let safe = value;
  for (const [name, secret] of Object.entries(process.env)) {
    if (!/password|secret|token|api[_-]?key|encryption[_-]?key|smtp_pass|database_url/i.test(name) || !secret || secret.length < 4) continue;
    safe = safe.split(secret).join('[redacted]');
    const encoded = encodeURIComponent(secret);
    if (encoded !== secret) safe = safe.split(encoded).join('[redacted]');
  }
  return safe
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9+/_=.-]+/gi, '$1 [redacted]')
    .replace(/\b(?:sk-(?:proj-|ant-api\d+-)?[\w-]{20,}|AIza[\w-]{30,}|gh[pousr]_[A-Za-z0-9]{30,}|sb_secret_[\w-]{16,})\b/g, '[redacted]')
    .replace(/(https?:\/\/|postgres(?:ql)?:\/\/)[^\s/@]+:[^\s/@]+@/gi, '$1[redacted]@')
    .replace(/((?:api[_-]?key|token|secret|password|credential)\s*[=:]\s*["']?)[^\s"'&,}]+/gi, '$1[redacted]');
}

function sanitize(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[nested]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    const safe = redactText(value);
    return safe.length > 500 ? `${safe.slice(0, 500)}…` : safe;
  }
  if (typeof value !== 'object') return value;
  if (value instanceof Error) return sanitize({ message: value.message, stack: value.stack }, depth + 1);
  if (Array.isArray(value)) return value.slice(0, 10).map((item) => sanitize(item, depth + 1));
  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    result[key] = REDACT_KEYS.test(key) ? '[redacted]' : sanitize(item, depth + 1);
  }
  return result;
}

function write(level: Level, message: string, meta?: Record<string, unknown>) {
  const line = {
    time: new Date().toISOString(),
    level,
    service: 'nayacura-api',
    message: redactText(message),
    ...(meta ? { meta: sanitize(meta) } : {}),
  };
  const output = JSON.stringify(line);
  if (level === 'error') console.error(output);
  else if (level === 'warn') console.warn(output);
  else console.log(output);
}

export const logger = {
  info: (message: string, meta?: Record<string, unknown>) => write('info', message, meta),
  warn: (message: string, meta?: Record<string, unknown>) => write('warn', message, meta),
  error: (message: string, meta?: Record<string, unknown>) => write('error', message, meta),
};

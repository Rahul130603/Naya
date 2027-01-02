// Every VITE_* value can reach the browser. Only reviewed public settings belong here.
const PUBLIC_SETTINGS = new Set([
  'VITE_API_URL', 'VITE_ROOM_API_URL', 'VITE_NOTIFY_URL',
  'VITE_TURN_URL', 'VITE_DEMO_BOOKING_PREVIEW',
]);
const KEY_PATTERN = /\b(?:sk-(?:proj-|ant-api\d+-)?[\w-]{20,}|AIza[\w-]{30,}|(?:AKIA|ASIA)[A-Z0-9]{16}|gh[pousr]_[A-Za-z0-9]{30,}|sb_secret_[\w-]{16,})\b|-----BEGIN .*PRIVATE KEY-----/;

export function assertNoClientSecrets(text, filename, environment = process.env) {
  const knownSecret = Object.entries(environment).some(([name, value]) =>
    /password|secret|token|api[_-]?key|encryption[_-]?key|smtp_pass|database_url/i.test(name)
      && typeof value === 'string' && value.length >= 12 && text.includes(value));
  if (KEY_PATTERN.test(text) || knownSecret) {
    throw new Error(`Possible secret in frontend output ${filename}. Remove it from client code and keep it in the backend environment.`);
  }
}

export function clientSecretGuard() {
  return {
    name: 'nayacura-client-secret-guard',
    generateBundle(_options, bundle) {
      for (const [filename, item] of Object.entries(bundle)) {
        if (item.type === 'chunk') assertNoClientSecrets(item.code, filename);
        else if (/\.(?:html|js|json|map|css)$/.test(filename)) {
          assertNoClientSecrets(typeof item.source === 'string' ? item.source : new TextDecoder().decode(item.source), filename);
        }
      }
    },
  };
}

export function assertPublicEnvironment(environment) {
  for (const [name, input] of Object.entries(environment)) {
    if (!name.startsWith('VITE_') || input === undefined || input === '') continue;
    const value = String(input);
    let unsafe = !PUBLIC_SETTINGS.has(name) || KEY_PATTERN.test(value);
    if (name.endsWith('_URL')) {
      try {
        const url = new URL(value, 'https://public-setting.invalid');
        unsafe ||= Boolean(url.username || url.password)
          || [...url.searchParams.keys()].some(key => /key|token|secret|password|credential|authorization/i.test(key));
      } catch { unsafe = true; }
    }
    if (unsafe) {
      // Print the variable name only, never its value.
      throw new Error(`${name} is not an approved public setting. Keep credentials in the backend environment and call them through an authenticated backend route.`);
    }
  }
}

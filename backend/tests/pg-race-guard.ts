import { existsSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { basename, isAbsolute, relative, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import type { Client } from 'pg';

export const RACE_MARKER_FILENAME = '.nayacura-race-marker.json';
export const RACE_DB_PREFIX = 'nayacura_race_';
export const RACE_DIR_PREFIX = 'nayacura-pg-race-';
export const RACE_IDENTITY_SCHEMA = 'nayacura_race_meta';
export const RACE_IDENTITY_TABLE = '_nayacura_disposable_identity';
export const APP_LOCAL_PG_PORT = 55432;

const LOOPBACK_HOSTS = new Set(['127.0.0.1', '127.0.0.1/32', '::1', '::1/128', '[::1]', 'localhost']);
const RACE_DB_PATTERN = /^nayacura_race_[a-z0-9_]{8,48}$/;

export interface RaceMarker {
  kind: 'nayacura-disposable-pg-race';
  runId: string;
  runToken: string;
  port: number;
  database: string;
  createdAt: string;
}

export interface RedactedTarget {
  protocol: string;
  host: string;
  port: number;
  database: string;
  schema: string;
}

export interface TargetValidationOptions {
  appDatabaseUrl?: string;
  localConfigPort?: number;
  localConfigDatabase?: string;
  expectedDatabase?: string;
}

export function normalizeHost(host: string): string {
  return host.trim().toLowerCase().replace(/^\[|\]$/g, '');
}

export function isLoopbackHost(host: string): boolean {
  const normalized = normalizeHost(host);
  return LOOPBACK_HOSTS.has(host.trim().toLowerCase()) || normalized === '127.0.0.1' || normalized === '::1';
}

export function redactConnectionTarget(rawUrl: string): RedactedTarget | null {
  try {
    const parsed = new URL(rawUrl);
    return {
      protocol: parsed.protocol,
      host: normalizeHost(parsed.hostname),
      port: parsed.port ? Number(parsed.port) : 5432,
      database: parsed.pathname.replace(/^\/+/, ''),
      schema: parsed.searchParams.get('schema') || 'public',
    };
  } catch {
    return null;
  }
}

export function redactSecrets(message: string): string {
  return message
    .replace(/postgres(?:ql)?:\/\/[^@\s]+@/gi, 'postgresql://[REDACTED]@')
    .replace(/password=[^&\s]+/gi, 'password=[REDACTED]');
}

function failClosed(reason: string): never {
  throw new Error(`[PG_RACE_GUARD] FAIL CLOSED: ${redactSecrets(reason)}`);
}

export function validateDisposableTargetUrl(
  rawUrl: string | undefined,
  options: TargetValidationOptions = {},
): RedactedTarget {
  if (!rawUrl || !rawUrl.trim()) {
    failClosed('Disposable PostgreSQL URL is absent.');
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    failClosed('Disposable PostgreSQL URL is malformed.');
  }

  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    failClosed(`Unsupported database protocol "${parsed.protocol}". Only postgresql:// is allowed.`);
  }

  const host = normalizeHost(parsed.hostname);
  if (!host || !isLoopbackHost(parsed.hostname)) {
    failClosed(`Non-loopback host "${host || '(empty)'}" is refused for disposable race tests.`);
  }

  const port = parsed.port ? Number(parsed.port) : 5432;
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    failClosed(`Invalid port "${parsed.port}".`);
  }

  if (port === APP_LOCAL_PG_PORT) {
    failClosed(`Port ${APP_LOCAL_PG_PORT} is reserved for the app local PostgreSQL cluster and is refused.`);
  }

  if (options.localConfigPort && port === options.localConfigPort) {
    failClosed(`Port ${port} matches .local/postgres.json and is refused.`);
  }

  const database = parsed.pathname.replace(/^\/+/, '');
  if (!RACE_DB_PATTERN.test(database)) {
    failClosed(
      `Database name "${database || '(empty)'}" is ambiguous or not a disposable race DB. ` +
        `Expected pattern ${RACE_DB_PATTERN.source}.`,
    );
  }

  if (options.expectedDatabase && database !== options.expectedDatabase) {
    failClosed(`Database name "${database}" does not match expected disposable DB "${options.expectedDatabase}".`);
  }

  const schema = parsed.searchParams.get('schema') || 'public';
  if (schema !== 'public') {
    failClosed(`Unexpected schema "${schema}". Only "public" is supported for migration verification.`);
  }

  if (options.appDatabaseUrl) {
    const appTarget = redactConnectionTarget(options.appDatabaseUrl);
    if (
      appTarget &&
      appTarget.port === port &&
      appTarget.database === database &&
      (appTarget.host === host || (isLoopbackHost(appTarget.host) && isLoopbackHost(host)))
    ) {
      failClosed('Target matches the app DATABASE_URL (host/port/database) and is refused.');
    }
  }

  if (options.localConfigDatabase && database === options.localConfigDatabase) {
    failClosed(`Database "${database}" matches .local/postgres.json database and is refused.`);
  }

  return {
    protocol: parsed.protocol,
    host,
    port,
    database,
    schema,
  };
}

export function isPathInside(parentDir: string, candidatePath: string): boolean {
  const rel = relative(parentDir, candidatePath);
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

export function readLocalPostgresConfigMeta(repoRoot: string): { port?: number; database?: string } {
  const configPath = resolve(repoRoot, '.local', 'postgres.json');
  if (!existsSync(configPath)) return {};
  try {
    const parsed = JSON.parse(readFileSync(configPath, 'utf8')) as { port?: unknown; database?: unknown };
    return {
      port: typeof parsed.port === 'number' ? parsed.port : undefined,
      database: typeof parsed.database === 'string' ? parsed.database : undefined,
    };
  } catch {
    return {};
  }
}

export function writeInstanceIdentityMarker(runDir: string, marker: RaceMarker): string {
  if (!marker.runId || marker.runToken.length < 16) {
    failClosed('Refusing to write marker without a valid runId and strong runToken.');
  }
  const resolvedTmp = realpathSync(tmpdir());
  const resolvedRunDir = realpathSync(runDir);
  if (!isPathInside(resolvedTmp, resolvedRunDir)) {
    failClosed(`Run directory "${resolvedRunDir}" must reside inside OS temp directory "${resolvedTmp}".`);
  }
  if (!basename(resolvedRunDir).startsWith(RACE_DIR_PREFIX)) {
    failClosed(`Run directory basename must start with "${RACE_DIR_PREFIX}".`);
  }
  const markerPath = resolve(resolvedRunDir, RACE_MARKER_FILENAME);
  writeFileSync(markerPath, JSON.stringify(marker, null, 2), { mode: 0o600 });
  return markerPath;
}

export function verifyMarkerFile(runDir: string, expectedRunId: string, expectedRunToken: string): RaceMarker {
  if (!existsSync(runDir)) {
    failClosed('Run directory does not exist.');
  }
  const resolvedTmp = realpathSync(tmpdir());
  const resolvedRunDir = realpathSync(runDir);
  if (!isPathInside(resolvedTmp, resolvedRunDir)) {
    failClosed('Run directory is outside OS temp directory.');
  }
  if (!basename(resolvedRunDir).startsWith(RACE_DIR_PREFIX)) {
    failClosed(`Run directory basename does not start with "${RACE_DIR_PREFIX}".`);
  }
  const markerPath = resolve(resolvedRunDir, RACE_MARKER_FILENAME);
  if (!existsSync(markerPath)) {
    failClosed('Run directory identity marker file is missing.');
  }
  let marker: RaceMarker;
  try {
    marker = JSON.parse(readFileSync(markerPath, 'utf8')) as RaceMarker;
  } catch {
    failClosed('Run directory identity marker file is unreadable.');
  }
  if (
    marker.kind !== 'nayacura-disposable-pg-race' ||
    marker.runId !== expectedRunId ||
    marker.runToken !== expectedRunToken
  ) {
    failClosed('Run directory identity marker does not match this run.');
  }
  return marker;
}

export interface PgIdentitySnapshot {
  database: string;
  user: string;
  serverAddr: string | null;
  serverPort: number;
  dataDirectory: string;
  databaseOid: number;
  serverVersion: string;
}

export async function verifyDatabaseIdentity(
  client: Client,
  expected: {
    database: string;
    port: number;
    runToken: string;
    expectedDataDir?: string;
    requireIdentityTable?: boolean;
  },
): Promise<PgIdentitySnapshot> {
  const result = await client.query<{
    db: string;
    usr: string;
    addr: string | null;
    port: number | null;
    data_dir: string;
    db_oid: number;
    ver: string;
  }>(`
    SELECT
      current_database() AS db,
      current_user AS usr,
      host(inet_server_addr()) AS addr,
      inet_server_port() AS port,
      current_setting('data_directory') AS data_dir,
      (SELECT oid::int FROM pg_database WHERE datname = current_database()) AS db_oid,
      current_setting('server_version') AS ver
  `);

  const row = result.rows[0];
  if (!row) failClosed('PostgreSQL identity query returned no rows.');

  if (row.db !== expected.database) {
    failClosed(`Connected database "${row.db}" does not match expected "${expected.database}".`);
  }

  if (row.port !== expected.port) {
    failClosed(`Connected server port "${row.port}" does not match expected "${expected.port}".`);
  }

  if (row.addr && !isLoopbackHost(row.addr)) {
    failClosed(`Connected server address "${row.addr}" is not loopback.`);
  }

  if (expected.expectedDataDir) {
    let actualDir = '';
    let expectedDir = '';
    try {
      actualDir = realpathSync(row.data_dir);
      expectedDir = realpathSync(expected.expectedDataDir);
    } catch {
      failClosed('Could not resolve PostgreSQL data_directory for identity verification.');
    }
    if (actualDir !== expectedDir) {
      failClosed(`PostgreSQL data_directory "${actualDir}" does not match expected ephemeral cluster "${expectedDir}".`);
    }
  }

  if (expected.requireIdentityTable) {
    const tbl = await client.query<{ exists: boolean }>(
      `SELECT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = $1 AND table_name = $2
      ) AS exists`,
      [RACE_IDENTITY_SCHEMA, RACE_IDENTITY_TABLE],
    );
    if (!tbl.rows[0]?.exists) {
      failClosed(`Identity table "${RACE_IDENTITY_SCHEMA}.${RACE_IDENTITY_TABLE}" is missing on target database.`);
    }
    const tokenRow = await client.query<{ run_token: string; database_name: string }>(
      `SELECT run_token, database_name FROM "${RACE_IDENTITY_SCHEMA}"."${RACE_IDENTITY_TABLE}" WHERE id = 1`,
    );
    const identity = tokenRow.rows[0];
    if (!identity || identity.run_token !== expected.runToken || identity.database_name !== expected.database) {
      failClosed('Target database identity table token or database_name does not match this run.');
    }
  }

  return {
    database: row.db,
    user: row.usr,
    serverAddr: row.addr,
    serverPort: row.port,
    dataDirectory: row.data_dir,
    databaseOid: row.db_oid,
    serverVersion: row.ver,
  };
}

export async function stampDatabaseIdentity(client: Client, database: string, runToken: string): Promise<void> {
  if (!RACE_DB_PATTERN.test(database) || runToken.length < 16) {
    failClosed('Refusing to stamp identity with invalid database name or weak runToken.');
  }
  await client.query(`CREATE SCHEMA IF NOT EXISTS "${RACE_IDENTITY_SCHEMA}"`);
  await client.query(`
    CREATE TABLE IF NOT EXISTS "${RACE_IDENTITY_SCHEMA}"."${RACE_IDENTITY_TABLE}" (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      database_name TEXT NOT NULL,
      run_token TEXT NOT NULL,
      stamped_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await client.query(
    `INSERT INTO "${RACE_IDENTITY_SCHEMA}"."${RACE_IDENTITY_TABLE}" (id, database_name, run_token)
     VALUES (1, $1, $2)
     ON CONFLICT (id) DO NOTHING`,
    [database, runToken],
  );
}

export function safeRemoveRunDir(runDir: string, expectedRunId: string, expectedRunToken: string): boolean {
  verifyMarkerFile(runDir, expectedRunId, expectedRunToken);
  rmSync(runDir, { recursive: true, force: true });
  return true;
}

export function validateExternalDisposableEnv(
  envMap: Record<string, string | undefined>,
  options: TargetValidationOptions = {},
): { url: string; expectedDatabase: string; runToken: string; target: RedactedTarget } {
  if (envMap.NAYACURA_RACE_PG_ALLOW_MIGRATE !== 'true') {
    failClosed('External disposable mode requires NAYACURA_RACE_PG_ALLOW_MIGRATE=true.');
  }
  const expectedDatabase = envMap.NAYACURA_RACE_PG_EXPECTED_DB || '';
  if (!RACE_DB_PATTERN.test(expectedDatabase)) {
    failClosed('External disposable mode requires NAYACURA_RACE_PG_EXPECTED_DB matching ^nayacura_race_[a-z0-9_]{8,48}$.');
  }
  const runToken = envMap.NAYACURA_RACE_PG_RUN_TOKEN || '';
  if (runToken.length < 16) {
    failClosed('External disposable mode requires NAYACURA_RACE_PG_RUN_TOKEN (>= 16 chars).');
  }
  const url = envMap.NAYACURA_RACE_PG_URL || '';
  const target = validateDisposableTargetUrl(url, { ...options, expectedDatabase });
  return { url, expectedDatabase, runToken, target };
}

export const BLOCKED_PROVIDER_ENV_VARS = [
  'LLM_API_KEY',
  'SGAI_API_KEY',
  'RAZORPAY_KEY_ID',
  'RAZORPAY_KEY_SECRET',
  'LIVEKIT_URL',
  'LIVEKIT_API_KEY',
  'LIVEKIT_API_SECRET',
  'TWILIO_ACCOUNT_SID',
  'TWILIO_AUTH_TOKEN',
  'TWILIO_SMS_FROM',
  'TWILIO_WHATSAPP_FROM',
  'FAST2SMS_API_KEY',
  'WHATSAPP_CLOUD_TOKEN',
  'WHATSAPP_PHONE_NUMBER_ID',
  'WHATSAPP_TEMPLATE_NAME',
  'SMTP_HOST',
  'SMTP_USER',
  'SMTP_PASS',
] as const;

export function applyOfflineProviderEnv(targetEnv: NodeJS.ProcessEnv = process.env): void {
  for (const key of BLOCKED_PROVIDER_ENV_VARS) {
    targetEnv[key] = '';
  }
  targetEnv.NODE_ENV = 'test';
  targetEnv.DEMO_MODE = 'true';
  targetEnv.COOKIE_SECURE = 'false';
  targetEnv.DATA_ENCRYPTION_KEY =
    targetEnv.DATA_ENCRYPTION_KEY || 'nayacura-disposable-pg-race-synthetic-key-not-prod';
  targetEnv.APP_URL = 'http://127.0.0.1:0';
  targetEnv.CORS_ORIGIN = 'http://127.0.0.1:0';
}

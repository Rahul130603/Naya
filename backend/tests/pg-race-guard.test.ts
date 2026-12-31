import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, describe, expect, it } from 'vitest';
import {
  RACE_DIR_PREFIX,
  RACE_MARKER_FILENAME,
  redactSecrets,
  safeRemoveRunDir,
  validateDisposableTargetUrl,
  validateExternalDisposableEnv,
  verifyDatabaseIdentity,
  verifyMarkerFile,
  writeInstanceIdentityMarker,
} from './pg-race-guard';

const createdDirs: string[] = [];

function makeTempRunDir(): string {
  const dir = mkdtempSync(join(tmpdir(), RACE_DIR_PREFIX));
  createdDirs.push(dir);
  return dir;
}

function makeFakeClient(row: {
  db: string;
  usr?: string;
  addr: string | null;
  port: number | null;
  data_dir: string;
  db_oid?: number;
  ver?: string;
}, identityTable?: { exists: boolean; run_token?: string; database_name?: string }) {
  return {
    query: async (sql: string) => {
      if (sql.includes('current_database()')) {
        return {
          rows: [{
            db: row.db,
            usr: row.usr || 'race_user',
            addr: row.addr,
            port: row.port,
            data_dir: row.data_dir,
            db_oid: row.db_oid ?? 12345,
            ver: row.ver || '19.0',
          }],
        };
      }
      if (sql.includes('information_schema.tables')) {
        return { rows: [{ exists: Boolean(identityTable?.exists) }] };
      }
      if (sql.includes('FROM "nayacura_race_meta"."_nayacura_disposable_identity"')) {
        return {
          rows: identityTable?.run_token
            ? [{ run_token: identityTable.run_token, database_name: identityTable.database_name }]
            : [],
        };
      }
      throw new Error(`Unexpected query: ${sql}`);
    },
  } as never;
}

describe('PostgreSQL race isolation guard (fail-closed)', () => {
  afterEach(() => {
    while (createdDirs.length) {
      const dir = createdDirs.pop()!;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('accepts a valid loopback ephemeral disposable target', () => {
    const target = validateDisposableTargetUrl(
      'postgresql://race_user:secret_pass_123@127.0.0.1:59123/nayacura_race_run01abc?schema=public',
      {
        appDatabaseUrl: 'postgresql://app:other@127.0.0.1:55432/nayacura?schema=public',
        localConfigPort: 55432,
        localConfigDatabase: 'nayacura',
      },
    );
    expect(target).toEqual({
      protocol: 'postgresql:',
      host: '127.0.0.1',
      port: 59123,
      database: 'nayacura_race_run01abc',
      schema: 'public',
    });
  });

  it('fails closed on missing, SQLite, or malformed URLs', () => {
    expect(() => validateDisposableTargetUrl(undefined)).toThrow(/FAIL CLOSED/);
    expect(() => validateDisposableTargetUrl('')).toThrow(/FAIL CLOSED/);
    expect(() => validateDisposableTargetUrl('file:./dev.db')).toThrow(/FAIL CLOSED/);
    expect(() => validateDisposableTargetUrl('not-a-url')).toThrow(/FAIL CLOSED/);
  });

  it('fails closed on non-loopback hosts without leaking credentials', () => {
    const raw = 'postgresql://prod_user:super_secret_pw@db.prod.example.com:5432/nayacura_race_run01abc';
    try {
      validateDisposableTargetUrl(raw);
      expect.unreachable('should have thrown');
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      expect(msg).toMatch(/Non-loopback host/);
      expect(msg).not.toContain('super_secret_pw');
      expect(msg).not.toContain('prod_user');
    }
  });

  it('fails closed on app local port, matching DATABASE_URL, and ambiguous DB names', () => {
    expect(() =>
      validateDisposableTargetUrl('postgresql://u:p@127.0.0.1:55432/nayacura_race_run01abc'),
    ).toThrow(/55432/);
    expect(() =>
      validateDisposableTargetUrl('postgresql://u:p@127.0.0.1:59124/nayacura_race_run01abc', {
        localConfigPort: 59124,
      }),
    ).toThrow(/\.local\/postgres\.json/);
    expect(() =>
      validateDisposableTargetUrl('postgresql://u:p@127.0.0.1:59125/nayacura_race_run01abc', {
        appDatabaseUrl: 'postgresql://u:p@localhost:59125/nayacura_race_run01abc',
      }),
    ).toThrow(/app DATABASE_URL/);
    for (const db of ['postgres', 'nayacura', 'nayacura_test', 'staging', 'production', 'nayacura_race_x']) {
      expect(() =>
        validateDisposableTargetUrl(`postgresql://u:p@127.0.0.1:59126/${db}`),
      ).toThrow(/ambiguous|disposable race DB/);
    }
  });

  it('redacts credentials in error messages', () => {
    const cleaned = redactSecrets('connect failed postgresql://admin:topsecret@127.0.0.1:59123/db password=alsosecret');
    expect(cleaned).not.toContain('topsecret');
    expect(cleaned).not.toContain('alsosecret');
    expect(cleaned).toContain('[REDACTED]');
  });

  it('requires all external disposable env flags and matching DB name', () => {
    expect(() => validateExternalDisposableEnv({})).toThrow(/ALLOW_MIGRATE/);
    expect(() =>
      validateExternalDisposableEnv({ NAYACURA_RACE_PG_ALLOW_MIGRATE: 'true' }),
    ).toThrow(/EXPECTED_DB/);
    expect(() =>
      validateExternalDisposableEnv({
        NAYACURA_RACE_PG_ALLOW_MIGRATE: 'true',
        NAYACURA_RACE_PG_EXPECTED_DB: 'nayacura_race_ext12345',
        NAYACURA_RACE_PG_RUN_TOKEN: 'short',
      }),
    ).toThrow(/RUN_TOKEN/);
    expect(() =>
      validateExternalDisposableEnv({
        NAYACURA_RACE_PG_ALLOW_MIGRATE: 'true',
        NAYACURA_RACE_PG_EXPECTED_DB: 'nayacura_race_ext12345',
        NAYACURA_RACE_PG_RUN_TOKEN: 'token-1234567890-abcdef',
        NAYACURA_RACE_PG_URL: 'postgresql://u:p@127.0.0.1:59130/nayacura_race_other999',
      }),
    ).toThrow(/does not match expected/);
  });

  it('verifies PostgreSQL server identity (database, port, loopback, data_directory, token table)', async () => {
    const runDir = makeTempRunDir();
    const dataDir = join(runDir, 'data');
    mkdirSync(dataDir, { recursive: true });
    const realDataDir = realpathSync(dataDir);

    const ok = await verifyDatabaseIdentity(
      makeFakeClient(
        { db: 'nayacura_race_ident001', addr: '127.0.0.1', port: 59200, data_dir: realDataDir },
        { exists: true, run_token: 'tok_0123456789abcdef', database_name: 'nayacura_race_ident001' },
      ),
      {
        database: 'nayacura_race_ident001',
        port: 59200,
        runToken: 'tok_0123456789abcdef',
        expectedDataDir: realDataDir,
        requireIdentityTable: true,
      },
    );
    expect(ok.database).toBe('nayacura_race_ident001');

    // Wrong database
    await expect(
      verifyDatabaseIdentity(
        makeFakeClient({ db: 'nayacura', addr: '127.0.0.1', port: 59200, data_dir: realDataDir }),
        { database: 'nayacura_race_ident001', port: 59200, runToken: 'tok_0123456789abcdef' },
      ),
    ).rejects.toThrow(/does not match expected/);

    // Wrong port
    await expect(
      verifyDatabaseIdentity(
        makeFakeClient({ db: 'nayacura_race_ident001', addr: '127.0.0.1', port: 5432, data_dir: realDataDir }),
        { database: 'nayacura_race_ident001', port: 59200, runToken: 'tok_0123456789abcdef' },
      ),
    ).rejects.toThrow(/server port/);

    // Also accept exact host CIDRs returned by PostgreSQL inet_server_addr()::text
    const okCidr = await verifyDatabaseIdentity(
      makeFakeClient({ db: 'nayacura_race_ident001', addr: '127.0.0.1/32', port: 59200, data_dir: realDataDir }),
      { database: 'nayacura_race_ident001', port: 59200, runToken: 'tok_0123456789abcdef' },
    );
    expect(okCidr.serverAddr).toBe('127.0.0.1/32');

    // Non-loopback server address
    await expect(
      verifyDatabaseIdentity(
        makeFakeClient({ db: 'nayacura_race_ident001', addr: '10.0.0.8', port: 59200, data_dir: realDataDir }),
        { database: 'nayacura_race_ident001', port: 59200, runToken: 'tok_0123456789abcdef' },
      ),
    ).rejects.toThrow(/not loopback/);
    await expect(
      verifyDatabaseIdentity(
        makeFakeClient({ db: 'nayacura_race_ident001', addr: '127.0.0.1/8', port: 59200, data_dir: realDataDir }),
        { database: 'nayacura_race_ident001', port: 59200, runToken: 'tok_0123456789abcdef' },
      ),
    ).rejects.toThrow(/not loopback/);

    // Wrong data_directory
    const otherDir = makeTempRunDir();
    await expect(
      verifyDatabaseIdentity(
        makeFakeClient({ db: 'nayacura_race_ident001', addr: '127.0.0.1', port: 59200, data_dir: otherDir }),
        {
          database: 'nayacura_race_ident001',
          port: 59200,
          runToken: 'tok_0123456789abcdef',
          expectedDataDir: realDataDir,
        },
      ),
    ).rejects.toThrow(/data_directory/);

    // Missing identity table
    await expect(
      verifyDatabaseIdentity(
        makeFakeClient(
          { db: 'nayacura_race_ident001', addr: '127.0.0.1', port: 59200, data_dir: realDataDir },
          { exists: false },
        ),
        {
          database: 'nayacura_race_ident001',
          port: 59200,
          runToken: 'tok_0123456789abcdef',
          requireIdentityTable: true,
        },
      ),
    ).rejects.toThrow(/missing/);

    // Wrong token in identity table
    await expect(
      verifyDatabaseIdentity(
        makeFakeClient(
          { db: 'nayacura_race_ident001', addr: '127.0.0.1', port: 59200, data_dir: realDataDir },
          { exists: true, run_token: 'wrong_token_00000000', database_name: 'nayacura_race_ident001' },
        ),
        {
          database: 'nayacura_race_ident001',
          port: 59200,
          runToken: 'tok_0123456789abcdef',
          requireIdentityTable: true,
        },
      ),
    ).rejects.toThrow(/token/);
  });

  it('writes/verifies run marker and refuses unsafe cleanup targets', () => {
    const runDir = makeTempRunDir();
    writeInstanceIdentityMarker(runDir, {
      kind: 'nayacura-disposable-pg-race',
      runId: 'run_abc',
      runToken: 'token_0123456789abcdef',
      port: 59300,
      database: 'nayacura_race_marker01',
      createdAt: new Date().toISOString(),
    });

    expect(verifyMarkerFile(runDir, 'run_abc', 'token_0123456789abcdef').runId).toBe('run_abc');
    expect(() => verifyMarkerFile(runDir, 'run_other', 'token_0123456789abcdef')).toThrow(/does not match/);
    expect(() => safeRemoveRunDir(runDir, 'run_abc', 'wrong_token_0123456789')).toThrow(/does not match/);
    expect(() => safeRemoveRunDir('d:\\NayacuraNew', 'run_abc', 'token_0123456789abcdef')).toThrow(/outside OS temp/);

    // Tampered marker
    const noPrefixDir = mkdtempSync(join(tmpdir(), 'other-prefix-'));
    createdDirs.push(noPrefixDir);
    writeFileSync(join(noPrefixDir, RACE_MARKER_FILENAME), '{}');
    expect(() => safeRemoveRunDir(noPrefixDir, 'run_abc', 'token_0123456789abcdef')).toThrow(/basename/);

    // Legitimate cleanup removes only this run's marked dir
    expect(safeRemoveRunDir(runDir, 'run_abc', 'token_0123456789abcdef')).toBe(true);
  });
});

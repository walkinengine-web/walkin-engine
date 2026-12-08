import { BackupScheduler } from '../src/scheduler/backup-scheduler';

/**
 * B9 regression guard: the pg_dump path used by BackupScheduler.dump() must
 * be OS-aware. Historically it hard-coded the Windows client path, so on the
 * POSIX VPS every 15-min backup failed with ENOENT and /opt/walkin/backups
 * stayed empty — silently erasing the RPO guarantee.
 */

const fsMock = { mkdirSync: jest.fn(), writeFileSync: jest.fn(), chmodSync: jest.fn(), readdirSync: jest.fn(() => []), unlinkSync: jest.fn() };
const zlibMock = { gzipSync: jest.fn((x: any) => `gz:${x}`) };
const cpMock: { execFileSync: jest.Mock } = { execFileSync: jest.fn(() => 'SELECT 1;') };

jest.mock('node:fs', () => fsMock);
jest.mock('node:zlib', () => zlibMock);
jest.mock('node:child_process', () => cpMock);

function makeScheduler(): BackupScheduler {
  return new BackupScheduler({} as any);
}

function setPlatform(p: string) {
  Object.defineProperty(process, 'platform', { value: p, configurable: true });
}

beforeEach(() => {
  jest.clearAllMocks(); // preserve fs/zlib mock implementations, clear call history
  cpMock.execFileSync.mockImplementation(() => 'SELECT 1;'); // pin default; the "failure" test overrides locally
  delete process.env.PG_DUMP_PATH;
  process.env.DATABASE_URL = 'postgresql://walkin:pw@127.0.0.1:5432/walkin_engine';
});

describe('BackupScheduler.dump() pg_dump path resolution', () => {
  it('POSIX: defaults to `pg_dump` on PATH (not the Windows client path)', async () => {
    setPlatform('linux');
    await makeScheduler().dump();
    expect(cpMock.execFileSync.mock.calls[0][0]).toBe('pg_dump');
  });

  it('Windows: defaults to the installed PostgreSQL 16 client', async () => {
    setPlatform('win32');
    await makeScheduler().dump();
    expect(cpMock.execFileSync.mock.calls[0][0]).toBe('C:/Program Files/PostgreSQL/16/bin/pg_dump.exe');
  });

  it('PG_DUMP_PATH override wins on any OS', async () => {
    setPlatform('linux');
    process.env.PG_DUMP_PATH = '/usr/lib/postgresql/16/bin/pg_dump';
    await makeScheduler().dump();
    expect(cpMock.execFileSync.mock.calls[0][0]).toBe('/usr/lib/postgresql/16/bin/pg_dump');
  });

  it('passes host/port/dbname derived from DATABASE_URL with PGPASSWORD', async () => {
    setPlatform('linux');
    await makeScheduler().dump();
    const [cmd, args, opts] = cpMock.execFileSync.mock.calls[0] as [string, string[], { env: Record<string, string> }];
    expect(args).toContain('-h');
    expect(args).toContain('127.0.0.1');
    expect(args).toContain('--dbname=walkin_engine');
    expect(opts.env.PGPASSWORD).toBe('pw');
  });

  it('throws an actionable error when DATABASE_URL is unset', async () => {
    setPlatform('linux');
    delete process.env.DATABASE_URL;
    await expect(makeScheduler().dump()).rejects.toThrow('DATABASE_URL not set');
  });
});

describe('BackupScheduler.backup() failure containment', () => {
  it('a failed dump does not crash the cron tick and lastSuccess() stays null', async () => {
    setPlatform('linux');
    cpMock.execFileSync.mockImplementation(() => {
      throw new Error('spawnSync /usr/bin/pg_dump ENOENT');
    });
    const s = makeScheduler();
    await expect(s.backup()).resolves.toBeUndefined(); // must NOT throw
    expect(s.lastSuccess()).toBeNull();
  });

  it('a successful dump records lastSuccess()', async () => {
    setPlatform('linux');
    const s = makeScheduler();
    await s.backup();
    expect(s.lastSuccess()).toBeInstanceOf(Date);
  });
});

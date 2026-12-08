import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../database/prisma.service';

/**
 * B9 — automated database backup trigger.
 * Every 15 minutes: pg_dump the whole schema → gzip → BACKUP_DIR, 7-day
 * retention. Failures are log-critical (limitation: no external alert channel
 * yet — surface via log aggregation/monitoring, see K-area). RPO target:
 * 15 min; RTO: one restore command (verified by drill, see BACKUP_DRILL.md).
 */
@Injectable()
export class BackupScheduler {
  private readonly logger = new Logger(BackupScheduler.name);
  private lastSuccessAt: Date | null = null;

  constructor(private readonly prisma: PrismaService) {}

  @Cron('*/15 * * * *', { name: 'db-backup' })
  async backup() {
    try {
      const file = await this.dump();
      this.lastSuccessAt = new Date();
      this.logger.log(`DB backup ok → ${file}`);
    } catch (e: any) {
      // limitation: no alert channel yet (monitoring, K-area) — the failure is
      // log-visible here; surface it via log aggregation / health in prod.
      this.logger.error(`DB backup FAILED: ${e.message}`);
    }
  }

  lastSuccess() {
    return this.lastSuccessAt;
  }

  /** Stream a plain pg_dump of the whole schema, gzip it, prune old copies. */
  async dump(): Promise<string> {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const zlib = await import('node:zlib');
    const { execFileSync } = await import('node:child_process');

    // Parse DATABASE_URL (what the app runs on): user/pass@host:port/db
    const m = /^postgres(ql)?:\/\/([^:]+):([^@]+)@([^:]+):(\d+)\/([^?]+)(?:\?.*)?$/.exec(
      process.env.DATABASE_URL || '',
    );
    if (!m) throw new Error('DATABASE_URL not set — cannot backup');
    const [, , user, pass, host, port, db] = m;

    const outDir = process.env.BACKUP_DIR || path.join(process.cwd(), 'backups');
    fs.mkdirSync(outDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const gz = path.join(outDir, `${db}-${stamp}.sql.gz`);

    // OS-aware default: Windows dev machines use the installed PostgreSQL
    // client; POSIX hosts (VPS) expect `pg_dump` on PATH (postgresql-client)
    // or an explicit PG_DUMP_PATH override.
    const defaultDump =
      process.platform === 'win32'
        ? 'C:/Program Files/PostgreSQL/16/bin/pg_dump.exe'
        : 'pg_dump';
    const sql = execFileSync(
      process.env.PG_DUMP_PATH || defaultDump,
      ['-h', host, '-p', port, '-U', user, `--dbname=${db}`, '--format=plain', '--no-owner'],
      { env: { ...process.env, PGPASSWORD: pass }, maxBuffer: 512 * 1024 * 1024 },
    );
    fs.writeFileSync(gz, zlib.gzipSync(sql));
    fs.chmodSync(gz, 0o600);

    // Retention: 7 days of dumps, oldest pruned.
    const cutoff = Date.now() - 7 * 24 * 3600 * 1000;
    for (const f of fs.readdirSync(outDir)) {
      if (!f.startsWith(`${db}-`) || !f.endsWith('.sql.gz')) continue;
      const t = Date.parse(f.replace(/\.sql\.gz$/, ''));
      if (!Number.isNaN(t) && t < cutoff) fs.unlinkSync(path.join(outDir, f));
    }
    return gz;
  }
}

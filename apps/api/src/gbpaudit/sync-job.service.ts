import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

/**
 * Sync Job Service (Module M)
 *
 * Tracks background data-collection jobs with idempotency, retry/backoff,
 * and deduplication. All jobs are tenant-scoped.
 *
 * Idempotency: each job carries an idempotencyKey. Before running, a
 * duplicate check (same tenant + jobType + idempotencyKey + window)
 * prevents re-running a recently-finished identical job.
 *
 * Retry: failed jobs increment attempt and set nextRetryAt with exponential
 * backoff (backoffSeconds = min(maxBackoff, base * 2^attempt)).
 *
 * Locking: a single "in-flight" guard per tenant+jobType prevents two
 * concurrent runs of the same job type (uses a simple row-level check on
 * status='RUNNING').
 */

export interface SyncJobStartInput {
  tenantId: string;
  provider: string;
  jobType: string; // e.g. 'GBP_PROFILE_AUDIT', 'SERP_CHECK', 'GEO_GRID'
  idempotencyKey?: string;
  maxAttempts?: number;
  metadata?: Record<string, any>;
}

export interface SyncJobResult {
  jobId: string;
  status: 'STARTED' | 'DUPLICATE_SKIPPED' | 'LOCKED';
  skippedReason?: string;
}

@Injectable()
export class SyncJobService {
  private readonly logger = new Logger(SyncJobService.name);
  private readonly DEFAULT_MAX_ATTEMPTS = 4;
  private readonly BACKOFF_BASE_SECONDS = 30;
  private readonly BACKOFF_MAX_SECONDS = 300;

  constructor(private readonly prisma: PrismaService) {}

  /** Register a new job row. Returns the created job id. */
  async start(input: SyncJobStartInput): Promise<SyncJobResult> {
    const { tenantId, provider, jobType, idempotencyKey, maxAttempts, metadata } = input;

    // 1) Idempotency check: if the same key finished successfully within the
    //    last hour, skip.
    if (idempotencyKey) {
      const recent = await this.prisma.client.syncJob.findFirst({
        where: {
          tenantId,
          jobType,
          idempotencyKey,
          status: 'COMPLETED',
          finishedAt: { gte: new Date(Date.now() - 3600_000) },
        },
      });
      if (recent) {
        this.logger.log(`SyncJob ${jobType} skipped: idempotent duplicate (${idempotencyKey})`);
        return { jobId: recent.id, status: 'DUPLICATE_SKIPPED', skippedReason: 'Idempotent duplicate within 1h window' };
      }
    }

    // 2) Locking check: is another job of the same type already RUNNING?
    const running = await this.prisma.client.syncJob.findFirst({
      where: { tenantId, jobType, status: 'RUNNING' },
    });
    if (running) {
      this.logger.log(`SyncJob ${jobType} skipped: already RUNNING (lock held)`);
      return { jobId: running.id, status: 'LOCKED', skippedReason: 'Another job of this type is already running' };
    }

    const row = await this.prisma.client.syncJob.create({
      data: {
        tenantId,
        provider,
        jobType,
        status: 'RUNNING',
        scheduledAt: new Date(),
        startedAt: new Date(),
        attempt: 1,
        maxAttempts: maxAttempts ?? this.DEFAULT_MAX_ATTEMPTS,
        idempotencyKey,
        metadata: metadata as any,
      },
    });

    this.logger.log(`SyncJob ${row.id} started tenant=${tenantId} type=${jobType} provider=${provider}`);
    return { jobId: row.id, status: 'STARTED' };
  }

  /** Mark a job finished. */
  async complete(jobId: string, itemsProcessed: number, itemsFailed = 0) {
    await this.prisma.client.syncJob.update({
      where: { id: jobId },
      data: { status: 'COMPLETED', finishedAt: new Date(), itemsProcessed, itemsFailed },
    });
  }

  /** Record a failure. Applies exponential backoff; sets status accordingly. */
  async fail(jobId: string, lastError: string) {
    const job = await this.prisma.client.syncJob.findUnique({ where: { id: jobId } });
    if (!job) return;

    const attempt = job.attempt ?? 1;
    const maxAttempts = job.maxAttempts ?? this.DEFAULT_MAX_ATTEMPTS;

    if (attempt >= maxAttempts) {
      await this.prisma.client.syncJob.update({
        where: { id: jobId },
        data: { status: 'FAILED', finishedAt: new Date(), lastError },
      });
      this.logger.warn(`SyncJob ${jobId} PERMANENTLY FAILED after ${attempt} attempts: ${lastError}`);
    } else {
      const backoff = Math.min(this.BACKOFF_MAX_SECONDS, this.BACKOFF_BASE_SECONDS * 2 ** attempt);
      await this.prisma.client.syncJob.update({
        where: { id: jobId },
        data: {
          status: 'RETRYING',
          attempt: attempt + 1,
          backoffSeconds: backoff,
          nextRetryAt: new Date(Date.now() + backoff * 1000),
          lastError,
        },
      });
      this.logger.log(`SyncJob ${jobId} attempt ${attempt} failed, retrying in ${backoff}s: ${lastError}`);
    }
  }

  /** Get the most recent job for a tenant+type. */
  async getLatest(tenantId: string, jobType: string) {
    return this.prisma.client.syncJob.findFirst({
      where: { tenantId, jobType },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Get all jobs for a tenant, most recent first. */
  async list(tenantId: string, limit = 20) {
    return this.prisma.client.syncJob.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }
}

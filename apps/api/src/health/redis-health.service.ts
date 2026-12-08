import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import type { Queue } from 'bull';

/**
 * Dependency health for the task-processing path, kept SEPARATE from the
 * core /health (database) indicator so a Redis outage is reported honestly
 * instead of the task-processing system being claimed healthy.
 *
 * - redis: PING on the tasks queue's own ioredis connection (no second pool).
 * - queue: getJobCounts() on the 'tasks' queue — a round-trip through Redis
 *          for the queue's data structures; readiness indicator.
 */
@Injectable()
export class RedisHealthService {
  private readonly logger = new Logger(RedisHealthService.name);

  constructor(@InjectQueue('tasks') private readonly tasksQueue: Queue) {}

  async check(): Promise<Record<string, unknown>> {
    const redis = await this.pingRedis();
    const queue = redis.status === 'up' ? await this.queueCounts() : null;
    const taskProcessingHealthy = redis.status === 'up' && !!queue;

    return {
      taskProcessingHealthy,
      redis,
      queue: queue ?? { status: 'unknown', note: 'not checked — redis down' },
      timestamp: new Date().toISOString(),
    };
  }

  private async pingRedis(): Promise<Record<string, unknown>> {
    try {
      // bull v4 exposes the underlying ioredis instance as `.client` on the
      // queue (not on the TS type — hence the cast; no second connection).
      const client = (this.tasksQueue as unknown as { client?: { ping(): Promise<string> } }).client;
      if (!client) return { status: 'unknown', note: 'no redis client bound to queue' };
      const pong: string = await client.ping();
      return { status: 'up', pong };
    } catch (error: any) {
      this.logger.warn(`Redis health check failed: ${error.message}`);
      return { status: 'down', error: error.message };
    }
  }

  private async queueCounts(): Promise<Record<string, unknown> | null> {
    try {
      // No-arg getJobCounts() returns counts for every state (waiting/active/
      // completed/failed/delayed) in one Redis round-trip.
      const counts = await this.tasksQueue.getJobCounts();
      return { status: 'up', name: 'tasks', counts: counts as unknown as Record<string, number> };
    } catch (error: any) {
      this.logger.warn(`Queue health check failed: ${error.message}`);
      return null;
    }
  }
}

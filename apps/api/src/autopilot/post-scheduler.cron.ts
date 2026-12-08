import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PostSchedulerService } from './post-scheduler.service';

/**
 * §10 POST_SCHEDULER — every 15 minutes, publish every due SCHEDULED GBP post
 * across tenants (the sweep is plan/consent/connection-guarded, so a quiet
 * tenant is a no-op). Cadence: every 15 minutes (the daily cycle runs 02:30,
 * backups run on the same 15-min beat) — this just catches scheduled posts
 * at/after their slot.
 */
@Injectable()
export class PostSchedulerCron {
  constructor(private readonly postScheduler: PostSchedulerService) {}

  @Cron('*/15 * * * *', { name: 'scheduled-gbp-posts-sweep' })
  async sweep() {
    await this.postScheduler.sweepAllTenants();
  }
}

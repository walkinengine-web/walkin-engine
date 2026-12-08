import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../database/prisma.service';
import { CompetitorWatchService } from './competitor-watch.service';

/**
 * §5.6 — weekly competitor watch: every Sunday (05:15 local, off-peak,
 * staggered away from the 02:30 daily GBP cycle sweep), run the diff for
 * every tenant that has seeded at least one Competitor row. Per-business
 * failures are recorded, never fatal; a business with no data stays
 * honestly GATED/NO_DATA and creates nothing.
 */
@Injectable()
export class CompetitorWatchScheduler {
  private readonly logger = new Logger(CompetitorWatchScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly watch: CompetitorWatchService,
  ) {}

  @Cron('15 5 * * 0', { name: 'weekly-competitor-watch' })
  async runWeeklyCompetitorWatch() {
    this.logger.log('Weekly competitor-watch sweep starting');
    const tenants = await this.prisma.client.competitor.findMany({
      distinct: ['tenantId'],
      select: { tenantId: true },
    });
    let businesses = 0;
    let created = 0;
    let gated = 0;
    for (const t of tenants) {
      try {
        const r = await this.watch.runWatchForTenant(t.tenantId);
        businesses += r.businesses;
        created += r.created;
        gated += r.gated;
      } catch (e: any) {
        this.logger.error(`Competitor-watch sweep failed for tenant ${t.tenantId}: ${e?.message}`);
      }
    }
    this.logger.log(`Weekly competitor-watch complete: ${businesses} business(es), ${created} recommendation(s) created, ${gated} gated/no-data`);
  }
}

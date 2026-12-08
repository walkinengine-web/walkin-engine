import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../database/prisma.service';
import { GbpCycleService } from './gbp-cycle.service';

/**
 * Daily autonomous sweep: every night (02:30 local), run the full GBP cycle
 * for every tenant that has ACTIVE businesses. The cycle itself is
 * plan-gated and idempotent, so this is safe to leave always-on.
 */
@Injectable()
export class GbpCycleScheduler {
  private readonly logger = new Logger(GbpCycleScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cycle: GbpCycleService,
  ) {}

  @Cron('30 2 * * *', { name: 'daily-gbp-cycle' })
  async runDailyGbpCycle() {
    this.logger.log('Daily GBP auto-cycle sweep starting');
    const tenants = await this.prisma.client.tenant.findMany({
      where: { status: 'ACTIVE' },
      select: { id: true },
    });
    let swept = 0;
    for (const t of tenants) {
      try {
        const r = await this.cycle.runCycleForTenant(t.id);
        if (r.businesses > 0) swept++;
      } catch (e: any) {
        this.logger.error(`GBP cycle sweep failed for tenant ${t.id}: ${e?.message}`);
      }
    }
    this.logger.log(`Daily GBP auto-cycle sweep complete: ${swept}/${tenants.length} tenants with businesses swept`);
  }
}

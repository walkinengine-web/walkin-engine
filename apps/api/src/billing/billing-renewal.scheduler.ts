import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../database/prisma.service';

/**
 * B7 — subscription lifecycle sweep (daily 03:00).
 * - ACTIVE / TRIALING whose period (or trial) end has passed → EXPIRED, so
 *   isPlanActive stops agent work. A renewed capture webhook re-activates
 *   (onPaymentCaptured), so this never blocks a paid renewal.
 * - EXPIRED rows past 30 days → CANCELLED (churn housekeeping).
 * Recurring auto-charges are NOT assumed: the gateway path here is
 * order+verify+webhook, so "renewal" = a new captured payment, not a silent
 * card charge.
 */
@Injectable()
export class BillingRenewalScheduler {
  private readonly logger = new Logger(BillingRenewalScheduler.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron('0 3 * * *', { name: 'billing-renewal-sweep' })
  async sweep() {
    const now = new Date();
    const staleCutoff = new Date(now.getTime() - 30 * 24 * 3600 * 1000);

    const expired = await this.prisma.client.subscription.updateMany({
      where: {
        status: { in: ['ACTIVE', 'TRIALING'] },
        NOT: { cancelAtPeriodEnd: true },
        OR: [
          { currentPeriodEnd: { lt: now } },
          { trialEnd: { lte: now }, status: 'TRIALING' },
        ],
      },
      data: { status: 'EXPIRED' },
    });

    const churned = await this.prisma.client.subscription.updateMany({
      where: { status: 'EXPIRED', updatedAt: { lt: staleCutoff } },
      data: { status: 'CANCELLED', canceledAt: now },
    });

    this.logger.log(
      `Billing sweep: ${expired.count} expired, ${churned.count} churned (30d)`,
    );
  }
}

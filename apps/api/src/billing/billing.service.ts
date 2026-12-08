import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { ApiResponseBuilder } from '../common/utils/api-response';
import { AuditService } from '../audit/audit.service';
import { PLANS } from '@walkin/shared';

@Injectable()
export class BillingService {
  constructor(private readonly prisma: PrismaService, private readonly audit?: AuditService) {}

  /** P1.10 — audit a billing event (tenant-scoped, redacted). Optional: no-op
   *  when the audit service is unavailable (tests / standalone). */
  private auditEvent(tenantId: string, type: string, payload: Record<string, unknown>) {
    this.audit?.record({ tenantId, type, source: 'billing', payload }).catch?.(() => undefined);
  }

  /**
   * P0.4 — verified-payment-event ledger. Records a gateway-delivered event
   * exactly once, keyed by (gateway, eventKey). The unique constraint makes
   * this atomic: the first delivery wins and is returned as `first:true`; any
   * retry/replay with the same key returns `first:false` so side effects
   * (plan activation, invoice rows) are applied exactly once. rawHash lets an
   * operator audit the exact bytes that were accepted.
   */
  async recordWebhookEvent(opts: {
    eventKey: string;
    eventType: string;
    tenantId?: string | null;
    paymentId?: string | null;
    orderId?: string | null;
    rawHash?: string | null;
    /** PROCESSED (default) | IGNORED (unresolvable tenant, no side effects). */
    status?: 'PROCESSED' | 'IGNORED';
  }): Promise<{ first: boolean }> {
    try {
      await this.prisma.client.webhookEvent.create({
        data: {
          gateway: 'razorpay',
          eventKey: opts.eventKey,
          eventType: opts.eventType,
          tenantId: opts.tenantId ?? null,
          paymentId: opts.paymentId ?? null,
          orderId: opts.orderId ?? null,
          status: opts.status || 'PROCESSED',
          rawHash: opts.rawHash ?? null,
        },
      });
      // P1.10 — every verified webhook delivery is an audited event.
      this.auditEvent(
        opts.tenantId || 'system',
        'AUDIT:WEBHOOK',
        {
          gateway: 'razorpay',
          eventType: opts.eventType,
          eventKey: opts.eventKey,
          paymentId: opts.paymentId ?? null,
          orderId: opts.orderId ?? null,
          rawHash: opts.rawHash ?? null,
          status: opts.status || 'PROCESSED',
        },
      );
      return { first: true };
    } catch (e: any) {
      // P2002 = unique violation: an identical event was already recorded →
      // this delivery is a retry/replay. Treat it as a no-op, not an error.
      if (e?.code === 'P2002') return { first: false };
      throw e;
    }
  }

  async getSubscription(tenantId: string) {
    const subscription = await this.prisma.client.subscription.findUnique({
      where: { tenantId },
    });

    if (!subscription) {
      throw new NotFoundException('Subscription not found');
    }

    return ApiResponseBuilder.success(subscription);
  }

  async createSubscription(tenantId: string, data: { planId: string; billingCycle: string }) {
    const now = new Date();
    const periodEnd = new Date(now);
    periodEnd.setMonth(periodEnd.getMonth() + (data.billingCycle === 'YEARLY' ? 12 : 1));

    const planNames: Record<string, string> = {
      FREE_TRIAL: 'Free Trial',
      STARTER: 'Starter',
      GROWTH: 'Growth',
      SCALE: 'Scale',
      ENTERPRISE: 'Enterprise',
    };

    // Upsert, not create: onboarding already creates the tenant's subscription
    // row (tenantId is unique), so a second create would 500 (P2002) and break
    // the whole "select plan → activate" paid flow.
    const subscription = await this.prisma.client.subscription.upsert({
      where: { tenantId },
      create: {
        tenantId,
        planId: data.planId,
        planName: planNames[data.planId] || 'Starter',
        status: 'TRIALING',
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        trialStart: now,
        trialEnd: data.planId === 'FREE_TRIAL' ? periodEnd : null,
      },
      update: {
        planId: data.planId,
        planName: planNames[data.planId] || 'Starter',
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
      },
    });

    return ApiResponseBuilder.success(subscription, 'Subscription created successfully');
  }

  async updateSubscription(tenantId: string, data: { planId: string; billingCycle?: string }) {
    await this.ensureSubscriptionExists(tenantId);

    const now = new Date();
    const periodEnd = new Date(now);
    const billingCycle = data.billingCycle || 'MONTHLY';
    periodEnd.setMonth(periodEnd.getMonth() + (billingCycle === 'YEARLY' ? 12 : 1));

    const planNames: Record<string, string> = {
      FREE_TRIAL: 'Free Trial',
      STARTER: 'Starter',
      GROWTH: 'Growth',
      SCALE: 'Scale',
      ENTERPRISE: 'Enterprise',
    };

    const subscription = await this.prisma.client.subscription.update({
      where: { tenantId },
      data: {
        planId: data.planId,
        planName: planNames[data.planId] || 'Starter',
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        status: 'ACTIVE',
      },
    });

    return ApiResponseBuilder.success(subscription, 'Subscription updated successfully');
  }

  /** B7 — verified webhook: a captured payment activates/extends the sub + invoices. */
  async onPaymentCaptured(tenantId: string, payment: any, orderPlanId?: string, orderNotes?: Record<string, string>) {
    await this.ensureSubscriptionExists(tenantId);
    const sub = await this.prisma.client.subscription.findUnique({ where: { tenantId } });
    const now = new Date();

    // Only a payment that covers the chosen term's price activates the plan.
    const planId = orderPlanId && PLANS[orderPlanId as keyof typeof PLANS] ? orderPlanId : sub?.planId || 'FREE_TRIAL';
    const plan = PLANS[planId as keyof typeof PLANS] || PLANS.FREE_TRIAL;

    // Resolve the billable term for this plan. Prefer the term recorded on the
    // order (orderNotes) so a 3-month/6-month/1-year purchase grants exactly
    // that period; fall back to the plan's default term.
    const terms: Array<{ cycle: string; months: number; price: number }> = (plan as any).terms || [];
    const requestedTerm: string | undefined = orderNotes?.term;
    const term =
      (requestedTerm ? terms.find((t) => t.cycle === requestedTerm) : undefined) ??
      terms[0];
    const termMonths = term?.months ?? 1;
    const termPricePaise = (term?.price ?? plan.priceMonthly) * 100;
    const periodEnd = new Date(now);
    periodEnd.setMonth(periodEnd.getMonth() + termMonths);

    // A non-billable plan (price 0 — FREE_TRIAL, custom ENTERPRISE) must never
    // be "activated" by a payment webhook: that would grant paid entitlements
    // for free. Record the money (if any) and leave the sub unchanged.
    if (plan.priceMonthly <= 0 && (term?.price ?? 0) <= 0) {
      await this.recordInvoice(tenantId, 'INVOICE', Number(payment?.amount || 0), {
        paymentId: payment?.id,
        planId,
        underpaid: true,
      });
      this.auditEvent(tenantId, 'AUDIT:BILLING', {
        event: 'payment.captured',
        paymentId: payment?.id,
        planId,
        note: 'Non-billable plan — recorded but not activated.',
      });
      return sub;
    }

    const paidPaise = Number(payment?.amount || 0);
    if (paidPaise < termPricePaise) {
      await this.recordInvoice(tenantId, 'INVOICE', paidPaise, { paymentId: payment?.id, planId, underpaid: true, term: term?.cycle });
      this.auditEvent(tenantId, 'AUDIT:BILLING', {
        event: 'payment.captured',
        paymentId: payment?.id,
        planId,
        underpaid: true,
        note: 'Underpayment recorded; no plan activation.',
      });
      return sub; // money is recorded, but no activation for an underpayment
    }

    const updated = await this.prisma.client.subscription.update({
      where: { tenantId },
      data: {
        status: 'ACTIVE',
        planId,
        planName: plan.name,
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        ...(payment?.id ? { razorpaySubscriptionId: payment.id } : {}),
      },
    });

    // Entitlements follow the paid plan (they were only ever set at signup).
    const tenant = await this.prisma.client.tenant.findUnique({ where: { id: tenantId } });
    await this.prisma.client.tenant.update({
      where: { id: tenantId },
      data: {
        plan: planId as any,
        status: 'ACTIVE' as any,
        limits: {
          ...((tenant?.limits as Record<string, unknown>) || {}),
          maxAgents: plan.maxAgents,
          maxTasksPerDay: plan.maxTasksPerDay,
          maxApiCallsPerDay: plan.maxApiCallsPerDay,
          maxBusinesses: plan.maxBusinesses,
          maxLocationsPerBusiness: plan.maxLocations,
          // Review-Growth entitlements (Phase 16) — the review-growth services
          // read these off Tenant.limits; a verified paid activation refreshes them.
          maxQrCampaigns: plan.maxQrCampaigns,
          monthlyQrScans: plan.monthlyQrScans,
          aiWritingRequestsPerDay: plan.aiWritingRequestsPerDay,
        },
      },
    });

    await this.recordInvoice(tenantId, 'INVOICE', payment?.amount || 0, {
      paymentId: payment?.id,
      planId: updated.planId,
    });

    // P1.10 — the activation itself is a sensitive billing event; audit it.
    this.auditEvent(tenantId, 'AUDIT:BILLING', {
      event: 'payment.captured',
      paymentId: payment?.id,
      orderId: payment?.order_id,
      planId: updated.planId,
      status: 'ACTIVE',
      note: 'Paid plan activated after verified payment webhook.',
    });

    return updated;
  }

  /** B7 — verified webhook: a failed charge flips the sub to PAST_DUE (work pauses via isPlanActive). */
  async onPaymentFailed(tenantId: string, payment: any) {
    await this.ensureSubscriptionExists(tenantId);
    // B7 — record the failed charge as a billing event so invoices + dunning
    // surfaces can show it (amount 0; the metadata carries the failure detail).
    await this.recordInvoice(tenantId, 'PAST_DUE_CHARGE', 0, {
      paymentId: payment?.id,
      reason: payment?.failure_reason || 'unknown',
    }).catch(() => undefined);
    this.auditEvent(tenantId, 'AUDIT:BILLING', {
      event: 'payment.failed',
      paymentId: payment?.id,
      reason: payment?.failure_reason || 'unknown',
      status: 'PAST_DUE',
    });
    return this.prisma.client.subscription.update({
      where: { tenantId },
      data: {
        status: 'PAST_DUE',
        metadata: {
          ...(await this.currentMetadata(tenantId)),
          lastPaymentFailure: {
            paymentId: payment?.id,
            reason: payment?.failure_reason || 'unknown',
            at: new Date().toISOString(),
          },
        },
      },
    });
  }

  /** B7 — invoice record (UsageRecord type INVOICE/REFUND/PAST_DUE_CHARGE). */
  async recordInvoice(tenantId: string, recordType: string, amount: number, detail?: Record<string, unknown>) {
    return this.prisma.client.usageRecord.create({
      data: {
        tenantId,
        recordType,
        resourceType: 'BILLING',
        amount: amount / 100, // razorpay paise → currency
        unit: 'INR',
        cost: 0,
        metadata: (detail || {}) as any,
      },
    });
  }

  /** B7 — list a tenant's invoices/billing events. */
  async getInvoices(tenantId: string) {
    const rows = await this.prisma.client.usageRecord.findMany({
      where: { tenantId, recordType: { in: ['INVOICE', 'REFUND', 'PAST_DUE_CHARGE'] } },
      orderBy: { recordedAt: 'desc' },
    });
    return ApiResponseBuilder.success(rows);
  }

  private async currentMetadata(tenantId: string) {
    const sub = await this.prisma.client.subscription.findUnique({ where: { tenantId } });
    return sub?.metadata && typeof sub.metadata === 'object'
      ? (sub.metadata as Record<string, unknown>)
      : {};
  }

  async cancelSubscription(tenantId: string) {
    await this.ensureSubscriptionExists(tenantId);

    const subscription = await this.prisma.client.subscription.update({
      where: { tenantId },
      data: {
        status: 'CANCELLED',
        cancelAtPeriodEnd: true,
        canceledAt: new Date(),
      },
    });

    this.auditEvent(tenantId, 'AUDIT:BILLING', { event: 'subscription.cancelled', status: 'CANCELLED' });

    return ApiResponseBuilder.success(subscription, 'Subscription cancelled successfully');
  }

  async getUsage(tenantId: string, startDate?: Date, endDate?: Date) {
    const start = startDate || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const end = endDate || new Date();

    const usage = await this.prisma.client.usageRecord.findMany({
      where: {
        tenantId,
        recordedAt: { gte: start, lte: end },
      },
      orderBy: { recordedAt: 'desc' },
    });

    const summary = await this.prisma.client.usageRecord.groupBy({
      by: ['recordType'],
      where: { tenantId, recordedAt: { gte: start, lte: end } },
      _sum: { amount: true, cost: true },
    });

    return ApiResponseBuilder.success({
      usage,
      summary: summary.map(s => ({
        recordType: s.recordType,
        totalAmount: s._sum.amount,
        totalCost: s._sum.cost,
      })),
    });
  }

  private async ensureSubscriptionExists(tenantId: string) {
    const subscription = await this.prisma.client.subscription.findUnique({ where: { tenantId } });
    if (!subscription) {
      throw new NotFoundException('Subscription not found');
    }
    return subscription;
  }
}

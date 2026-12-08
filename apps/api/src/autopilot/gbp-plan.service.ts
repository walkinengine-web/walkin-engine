import { randomUUID } from 'crypto';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { classifyBusinessType, PLAN_TEMPLATES, SEO_PLAYBOOKS } from '@walkin/shared';
import type { BusinessType, PlanTemplateItem } from '@walkin/shared';

export interface PlanItemView {
  id: string;
  sequence: number;
  day: number;
  dueAt: string;
  phaseIndex: number;
  phaseName: string;
  lever: string;
  title: string;
  detail: string | null;
  target: string | null;
  impact: string;
  autonomy: string;
  status: string;
  completedAt: string | null;
  recommendationId: string | null;
}

export interface PlanPhaseView {
  id: string;
  index: number;
  name: string;
  goal: string | null;
  kpi: string | null;
  target: string | null;
  startDay: number;
  endDay: number;
  startsAt: string;
  endsAt: string;
  status: string;
  items: PlanItemView[];
}

export interface PlanView {
  id: string;
  businessId: string;
  businessType: string;
  horizonDays: number;
  startedAt: string;
  endsAt: string;
  status: string;
  northStar: string | null;
  summary: string | null;
  version: number;
  phases: PlanPhaseView[];
  /** The day's slice — what the cycle may act on today. */
  today: PlanItemView[];
  progress: { total: number; done: number; skipped: number; failed: number; planned: number; percent: number };
}

const DAY_MS = 86_400_000;

/** Ids are explicit so nested phase/item creates can connect to their parents. */
const newId = (): string => randomUUID();

/**
 * The 90-day forward plan (§1.4): the *why* behind the daily cycle.
 *
 * Built deterministically from PLAN_TEMPLATES keyed by businessType — no LLM in
 * the path, so two clients of different types provably get different phases,
 * levers, cadence and targets. One ACTIVE plan per business (schema enforces
 * `@@unique([businessId, status])`); a rebuild supersedes the previous one
 * instead of orphaning it.
 *
 * Every item is a unit of work the cycle can execute: `autonomy = AUTO` items
 * the scheduler may act on unattended, `APPROVAL` items wait for the owner.
 * Item → Recommendation links are resolved by title against the business's live
 * recommendations, so approving a rec moves the plan forward.
 */
@Injectable()
export class GbpPlanService {
  private readonly logger = new Logger(GbpPlanService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Create or refresh the ACTIVE plan. Idempotent: a rebuild happens only when
   * no ACTIVE plan exists or the business type changed. Returns the plan.
   */
  async ensurePlan(tenantId: string, businessId: string, horizonDays = 90): Promise<PlanView> {
    const business = await this.prisma.client.business.findFirst({
      where: { tenantId, id: businessId },
      select: { id: true, industry: true, city: true, country: true, businessType: true },
    });
    if (!business) throw new NotFoundException('Business not found');

    const locations = await this.prisma.client.location.count({ where: { businessId } });
    const cls = classifyBusinessType({
      industry: business.industry,
      city: business.city,
      country: business.country,
      locationCount: locations,
    });
    // The row's own businessType wins when it is one we have a template for —
    // ensureStrategy owns classification; this service only builds from it.
    const businessType: BusinessType =
      business.businessType && business.businessType in PLAN_TEMPLATES
        ? (business.businessType as BusinessType)
        : cls.businessType;

    const existing = await this.prisma.client.plan.findFirst({
      where: { tenantId, businessId, status: 'ACTIVE' },
      include: { phases: { orderBy: { index: 'asc' }, include: { items: { orderBy: { sequence: 'asc' } } } } },
    });

    if (existing && existing.businessType === businessType) {
      return this.toView(existing);
    }
    if (existing) {
      await this.prisma.client.plan.update({ where: { id: existing.id }, data: { status: 'SUPERSEDED' } });
      this.logger.log(`Plan ${existing.id} superseded: ${existing.businessType} → ${businessType} (biz ${businessId})`);
    }

    const plan = await this.build(tenantId, businessId, businessType, horizonDays);
    this.logger.log(
      `Plan ${plan.id} built for ${businessId}: ${businessType}, ${plan.phases.length} phases, ${plan.progress.total} items`,
    );
    return plan;
  }

  /** The ACTIVE plan as the dashboard sees it (null when none exists yet). */
  async getPlan(tenantId: string, businessId: string): Promise<PlanView | null> {
    const plan = await this.prisma.client.plan.findFirst({
      where: { tenantId, businessId, status: 'ACTIVE' },
      include: { phases: { orderBy: { index: 'asc' }, include: { items: { orderBy: { sequence: 'asc' } } } } },
    });
    return plan ? this.toView(plan) : null;
  }

  /**
   * Today's slice for the cycle: the earliest due, still-PLANNED items across
   * the horizon. The cycle acts on these instead of re-deriving priorities.
   */
  async getDueItems(tenantId: string, businessId: string, limit = 5): Promise<PlanItemView[]> {
    const plan = await this.getPlan(tenantId, businessId);
    if (!plan) return [];
    return this.dueFrom(plan, limit);
  }

  /** Mark an item settled (after the cycle executes it, or on approval). */
  async completeItem(
    tenantId: string,
    itemId: string,
    status: 'DONE' | 'SKIPPED' | 'FAILED' = 'DONE',
  ): Promise<void> {
    const item = await this.prisma.client.planItem.findFirst({ where: { id: itemId, tenantId } });
    if (!item) throw new NotFoundException('Plan item not found');
    await this.prisma.client.planItem.update({
      where: { id: itemId },
      data: { status, completedAt: status === 'DONE' ? new Date() : null },
    });
    await this.refreshPhaseStatuses(item.planId);
  }

  /** Recompute phase statuses from item states; close the plan when all settle. */
  private async refreshPhaseStatuses(planId: string): Promise<void> {
    const phases = await this.prisma.client.planPhase.findMany({
      where: { planId },
      include: { items: { select: { status: true } } },
    });
    for (const phase of phases) {
      const total = phase.items.length;
      const settled = phase.items.filter((i) => i.status === 'DONE' || i.status === 'SKIPPED').length;
      const next = total > 0 && settled === total ? 'COMPLETE' : settled > 0 ? 'ACTIVE' : phase.status;
      if (next !== phase.status) {
        await this.prisma.client.planPhase.update({ where: { id: phase.id }, data: { status: next } });
      }
    }
    const remaining = phases
      .flatMap((p) => p.items)
      .filter((i) => i.status !== 'DONE' && i.status !== 'SKIPPED').length;
    if (remaining === 0 && phases.length > 0) {
      await this.prisma.client.plan.update({ where: { id: planId }, data: { status: 'COMPLETED' } });
    }
  }

  /** Materialize a template into Plan + PlanPhase + PlanItem rows. */
  private async build(
    tenantId: string,
    businessId: string,
    businessType: BusinessType,
    horizonDays: number,
  ): Promise<PlanView> {
    const template = PLAN_TEMPLATES[businessType];
    const playbook = SEO_PLAYBOOKS[businessType];
    const startedAt = new Date();
    const endsAt = new Date(startedAt.getTime() + horizonDays * DAY_MS);

    // Resolve template → live recommendation links once, by title.
    const recs = await this.prisma.client.recommendation.findMany({
      where: { tenantId, businessId, status: { in: ['PENDING', 'APPROVED'] } },
      select: { id: true, title: true },
    });
    const recByTitle = new Map(recs.map((r) => [r.title, r.id] as const));

    const [b0, b1, b2] = template.boundaries;
    const bounds: Array<[number, number]> = [
      [b0, b1],
      [b1, b2],
      [b2, 1],
    ];

    // Explicit ids: the nested item create needs `plan` and `phase` connects,
    // which requires the parents' ids up front.
    const planId = newId();
    const plan = await this.prisma.client.plan.create({
      data: {
        id: planId,
        tenantId,
        businessId,
        businessType,
        horizonDays,
        startedAt,
        endsAt,
        status: 'ACTIVE',
        northStar: template.northStar,
        summary: `${template.summary} Cadence: ${playbook.cadence}.`,
        version: 1,
        phases: {
          create: template.phases.map((phase, index) => {
            const [from, to] = bounds[index];
            const startDay = Math.floor(from * horizonDays);
            const endDay = index === template.phases.length - 1 ? horizonDays : Math.floor(to * horizonDays);
            const phaseId = newId();
            return {
              id: phaseId,
              tenantId,
              businessId,
              index,
              name: phase.name,
              goal: phase.goal,
              startDay,
              endDay,
              startsAt: new Date(startedAt.getTime() + startDay * DAY_MS),
              endsAt: new Date(startedAt.getTime() + endDay * DAY_MS),
              kpi: phase.kpi,
              target: phase.target,
              status: 'PENDING',
              items: {
                create: phase.items.map((item, seq) =>
                  this.toItemRow(
                    tenantId,
                    businessId,
                    planId,
                    phaseId,
                    item,
                    seq,
                    from,
                    to,
                    horizonDays,
                    startedAt,
                    recByTitle,
                  ),
                ),
              },
            };
          }),
        },
      },
      include: { phases: { orderBy: { index: 'asc' }, include: { items: { orderBy: { sequence: 'asc' } } } } },
    });
    return this.toView(plan);
  }

  private toItemRow(
    tenantId: string,
    businessId: string,
    planId: string,
    phaseId: string,
    item: PlanTemplateItem,
    sequence: number,
    from: number,
    to: number,
    horizonDays: number,
    startedAt: Date,
    recByTitle: Map<string, string>,
  ) {
    // Position inside the phase → absolute day in the plan horizon.
    const day = Math.min(
      horizonDays - 1,
      Math.max(0, Math.round(from * horizonDays + item.at * (to - from) * horizonDays)),
    );
    const recommendationId = item.closesRecommendationTitle
      ? recByTitle.get(item.closesRecommendationTitle) ?? null
      : null;
    return {
      id: newId(),
      tenantId,
      businessId,
      sequence,
      day,
      dueAt: new Date(startedAt.getTime() + day * DAY_MS),
      lever: item.lever,
      title: item.title,
      detail: item.detail,
      target: item.target,
      impact: item.impact,
      autonomy: item.autonomy,
      status: 'PLANNED',
      // Nested create under the phase: Prisma links `phase` implicitly and
      // rejects an explicit connect — only the grandparent `plan` is settable.
      plan: { connect: { id: planId } },
      ...(recommendationId ? { recommendation: { connect: { id: recommendationId } } } : {}),
    };
  }

  private dueFrom(plan: PlanView, limit: number): PlanItemView[] {
    const now = Date.now();
    return plan.phases
      .flatMap((p) => p.items)
      .filter((i) => i.status === 'PLANNED' && new Date(i.dueAt).getTime() <= now)
      .sort((a, b) => a.day - b.day || a.sequence - b.sequence)
      .slice(0, limit);
  }

  private toView(plan: any): PlanView {
    const phases: PlanPhaseView[] = (plan.phases || []).map((p: any) => ({
      id: p.id,
      index: p.index,
      name: p.name,
      goal: p.goal ?? null,
      kpi: p.kpi ?? null,
      target: p.target ?? null,
      startDay: p.startDay,
      endDay: p.endDay,
      startsAt: p.startsAt?.toISOString?.() ?? '',
      endsAt: p.endsAt?.toISOString?.() ?? '',
      status: p.status,
      items: (p.items || []).map((i: any) => this.itemView(i, p.index, p.name)),
    }));

    const all = phases.flatMap((p) => p.items);
    const count = (s: string) => all.filter((i) => i.status === s).length;
    const done = count('DONE');
    const skipped = count('SKIPPED');
    const failed = count('FAILED');
    const planned = count('PLANNED');

    const view: PlanView = {
      id: plan.id,
      businessId: plan.businessId,
      businessType: plan.businessType,
      horizonDays: plan.horizonDays,
      startedAt: plan.startedAt?.toISOString?.() ?? '',
      endsAt: plan.endsAt?.toISOString?.() ?? '',
      status: plan.status,
      northStar: plan.northStar ?? null,
      summary: plan.summary ?? null,
      version: plan.version,
      phases,
      today: [],
      progress: {
        total: all.length,
        done,
        skipped,
        failed,
        planned,
        percent: all.length ? Math.round(((done + skipped) / all.length) * 100) : 0,
      },
    };
    // "Today" = open items already due, capped — the dashboard shows the next
    // move, not a backlog.
    view.today = this.dueFrom(view, 5);
    return view;
  }

  private itemView(i: any, phaseIndex: number, phaseName: string): PlanItemView {
    return {
      id: i.id,
      sequence: i.sequence,
      day: i.day,
      dueAt: i.dueAt?.toISOString?.() ?? '',
      phaseIndex,
      phaseName,
      lever: i.lever,
      title: i.title,
      detail: i.detail ?? null,
      target: i.target ?? null,
      impact: i.impact,
      autonomy: i.autonomy,
      status: i.status,
      completedAt: i.completedAt?.toISOString?.() ?? null,
      recommendationId: i.recommendationId ?? null,
    };
  }
}

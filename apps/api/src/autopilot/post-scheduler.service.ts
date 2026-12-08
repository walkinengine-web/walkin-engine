import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { AutopilotService } from './autopilot.service';
import { ConsentService } from '../consent/consent.service';
import { ApprovalService } from '../approvals/approval.service';
import { GbpReviewsPostsService } from '../integrations/gbp-reviews-posts.service';
import { AuditService } from '../audit/audit.service';

/**
 * §10 POST_SCHEDULER — the real executor for scheduled GBP posts.
 *
 * The catalog already had a POST_SCHEDULER agent and the marketing module can
 * create SCHEDULED posts with a `scheduledAt`, but NOTHING ever published a
 * due post to Google: scheduled posts sat in the DB forever (plan E2E #3 —
 * "AI schedules post → auto-publishes → performance tracked" — was the open
 * link).
 *
 * Honesty contract (same as the §2 autonomous loop):
 *   - Guardrails first — P0.1 plan gate, B10 consent, connected GBP. Any
 *     trip → zero writes, an honest status, no fabrication.
 *   - LOW-risk topics (STANDARD / UPDATE / TIP availability-style posts)
 *     publish Tier A — the owner already consented to automated actions.
 *   - HIGH-risk topics (OFFER / EVENT / PRODUCT — commitments and prices)
 *     queue a Tier-B PENDING `ActionApproval`; the owner approves in the UI
 *     and the loop's existing executor publishes it to Google. Never silent.
 *   - A failed publish marks the post FAILED with the real Google status —
 *     never "PUBLISHED", and a FAILED row is not retried by the sweep.
 */

export type SchedulerStatus =
  | 'OK'
  | 'PARTIAL'
  | 'NOOP'
  | 'NO_DUE_POSTS'
  | 'PLAN_NOT_ACTIVE'
  | 'CONSENT_REQUIRED'
  | 'DISCONNECTED'
  | 'ERROR';

export interface PostSchedulerAction {
  kind: 'POST_PUBLISH';
  tier: 'A' | 'B';
  status: string;
  ref: string;
  note?: string;
}

export interface PostSchedulerResult {
  status: SchedulerStatus;
  published: number;
  failed: number;
  queuedForApproval: number;
  actions: PostSchedulerAction[];
  reported: boolean;
  note?: string;
}

/** High-risk topics: a commitment or price the owner must tap (Tier B). */
const HIGH_RISK_TOPICS = new Set(['OFFER', 'EVENT', 'PRODUCT']);
/** The GBP post platforms stored on `Post.platform` (marketing default 'GBP'
 *  + the GBP layer's 'GOOGLE'). */
export const GBP_POST_PLATFORMS = ['GBP', 'GOOGLE'];

@Injectable()
export class PostSchedulerService {
  private readonly logger = new Logger(PostSchedulerService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly autopilot: AutopilotService,
    private readonly consent: ConsentService,
    private readonly approvals: ApprovalService,
    private readonly gbpReviews: GbpReviewsPostsService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Publish the due SCHEDULED GBP posts for one business (or every business
   * of the tenant when `businessId` is omitted). Guardrails are evaluated
   * before any write; the connection check is per business, so a tenant with
   * mixed connections publishes what it can and honestly reports the rest.
   */
  async publishDue(tenantId: string, businessId?: string): Promise<PostSchedulerResult> {
    const base: PostSchedulerResult = {
      status: 'NOOP',
      published: 0,
      failed: 0,
      queuedForApproval: 0,
      actions: [],
      reported: false,
    };

    try {
      // Guardrail 1 — P0.1: a PENDING/unpaid subscription grants nothing.
      if (!(await this.autopilot.isPlanActive(tenantId))) {
        base.status = 'PLAN_NOT_ACTIVE';
        base.note = 'Plan is not active — scheduled posts were not processed.';
        return base;
      }
      // Guardrail 2 — B10 express consent for automated GBP actions.
      const consentState = await this.consent.current(tenantId);
      if (!consentState.automatedActionsConsent) {
        base.status = 'CONSENT_REQUIRED';
        base.note = 'No automated-actions consent on record — no external writes.';
        return base;
      }

      const now = new Date();
      const due = await this.prisma.client.post.findMany({
        where: {
          tenantId,
          status: 'SCHEDULED',
          platform: { in: GBP_POST_PLATFORMS },
          scheduledAt: { lte: now },
          ...(businessId ? { businessId } : {}),
        },
        orderBy: { scheduledAt: 'asc' },
        take: 100,
      });
      if (due.length === 0) {
        base.status = 'NO_DUE_POSTS';
        base.note = 'No due scheduled GBP posts.';
        return base;
      }

      const businesses = [...new Set(due.map((p) => p.businessId))];
      let handled = 0;
      for (const bizId of businesses) {
        const bizPosts = due.filter((p) => p.businessId === bizId);
        // Guardrail 3 — a disconnected GBP never publishes (per business).
        if (!(await this.autopilot.hasGbpConnected(tenantId, bizId))) {
          for (const post of bizPosts) {
            base.actions.push({
              kind: 'POST_PUBLISH',
              tier: 'A',
              status: 'DISCONNECTED',
              ref: post.id,
              note: 'Google Business Profile is not connected — nothing was sent.',
            });
          }
          continue;
        }
        handled += await this.publishBusinessPosts(base, tenantId, bizId, bizPosts);
      }

      if (handled === 0) {
        base.status = 'DISCONNECTED';
        base.note = 'No connected GBP to publish to — nothing was sent.';
        return base;
      }

      base.status = base.failed > 0 ? 'PARTIAL' : 'OK';
      base.reported = await this.report(base, tenantId, businesses);
      await this.audit.record({
        tenantId,
        type: 'POST_SCHEDULER',
        source: 'post-scheduler',
        businessId: businesses.length === 1 ? businesses[0] : undefined,
        payload: {
          status: base.status,
          published: base.published,
          failed: base.failed,
          queuedForApproval: base.queuedForApproval,
        },
      });
      this.logger.log(
        `PostScheduler ${tenantId}: ${base.status} published=${base.published} failed=${base.failed} queued=${base.queuedForApproval}`,
      );
      return base;
    } catch (e: any) {
      base.status = 'ERROR';
      base.note = e?.message ?? String(e);
      this.logger.error(`PostScheduler ${tenantId} failed: ${e?.message}`);
      return base;
    }
  }

  /**
   * The sweep a cron runs: every due SCHEDULED GBP post across tenants,
   * through the same guardrailed path.
   */
  async sweepAllTenants(): Promise<{ tenants: number; published: number; failed: number; queued: number }> {
    const now = new Date();
    const rows = await this.prisma.client.post.findMany({
      where: { status: 'SCHEDULED', platform: { in: GBP_POST_PLATFORMS }, scheduledAt: { lte: now } },
      select: { tenantId: true },
      distinct: ['tenantId'],
      take: 500,
    });
    let published = 0;
    let failed = 0;
    let queued = 0;
    for (const { tenantId } of rows) {
      try {
        const r = await this.publishDue(tenantId);
        published += r.published;
        failed += r.failed;
        queued += r.queuedForApproval;
      } catch (e: any) {
        this.logger.error(`Post-scheduler sweep failed for tenant ${tenantId}: ${e?.message}`);
      }
    }
    this.logger.log(
      `Scheduled-post sweep complete: ${rows.length} tenants, published=${published} failed=${failed} queued=${queued}`,
    );
    return { tenants: rows.length, published, failed, queued };
  }

  /**
   * One explicit GBP publish for a specific post (the marketing endpoint's
   * real write path). Never a local status flip: the post goes through the
   * genuine v4 publisher and the result reflects Google's answer.
   */
  async publishOne(tenantId: string, postId: string): Promise<{ published: boolean; status: string; note: string }> {
    const post = await this.prisma.client.post.findFirst({ where: { id: postId, tenantId } });
    if (!post) throw new NotFoundException('Post not found');
    if (!GBP_POST_PLATFORMS.includes(post.platform)) {
      return {
        published: false,
        status: 'NOT_GBP',
        note: `Post platform "${post.platform}" is not a Google Business Profile post — nothing was sent to Google.`,
      };
    }
    if (post.status === 'PUBLISHED') {
      return { published: true, status: 'PUBLISHED', note: 'Already published to the connected Google Business Profile.' };
    }
    if (post.status !== 'APPROVED') {
      // Owner explicitly publishing = the approval. (Drafts/owner-created
      // posts get approved as the owner before the Google write.)
      await this.gbpReviews.approvePost(postId, tenantId, 'owner');
    }
    const res = await this.gbpReviews.publishPost(tenantId, post.businessId, postId);
    if (!res.published) {
      await this.markFailed(postId, res.status, res.note);
    }
    return { published: res.published, status: res.status, note: res.note };
  }

  private async publishBusinessPosts(
    base: PostSchedulerResult,
    tenantId: string,
    bizId: string,
    posts: any[],
  ): Promise<number> {
    let handled = 0;
    const postsAgent = await this.resolvePostsAgent(tenantId, bizId);
    for (const post of posts) {
      const topic = String(post.topic || post.contentType || 'STANDARD').toUpperCase();
      const tier: 'A' | 'B' = HIGH_RISK_TOPICS.has(topic) ? 'B' : 'A';
      if (tier === 'A') {
        await this.gbpReviews.approvePost(post.id, tenantId, 'POST_SCHEDULER');
        const res = await this.gbpReviews.publishPost(tenantId, bizId, post.id);
        if (res.published) {
          base.published++;
          base.actions.push({ kind: 'POST_PUBLISH', tier, status: 'PUBLISHED', ref: post.id, note: res.note });
        } else {
          base.failed++;
          base.actions.push({ kind: 'POST_PUBLISH', tier, status: res.status, ref: post.id, note: res.note });
          await this.markFailed(post.id, res.status, res.note);
        }
        handled++;
      } else {
        // HIGH risk (offers / events / products): owner must tap. Dedupe
        // against an existing PENDING approval for the same post.
        if (postsAgent) {
          const pending = await this.prisma.client.actionApproval.findMany({
            where: {
              tenantId,
              agentId: postsAgent,
              businessId: bizId,
              actionType: 'POST_PUBLISH',
              status: 'PENDING',
            },
            select: { actionData: true },
          });
          const dup = pending.some((a) => {
            const data = a.actionData && typeof a.actionData === 'object' ? (a.actionData as any) : {};
            return data.postId === post.id;
          });
          if (!dup) {
            await this.approvals.create(tenantId, {
              agentId: postsAgent,
              businessId: bizId,
              actionType: 'POST_PUBLISH',
              actionData: { postId: post.id, topic, scheduledAt: post.scheduledAt?.toISOString?.() ?? null },
              reason: `Scheduled ${topic} post is due — high-risk topic, needs owner approval before publishing to Google.`,
              riskLevel: 'HIGH',
            });
            base.queuedForApproval++;
            base.actions.push({
              kind: 'POST_PUBLISH',
              tier,
              status: 'PENDING_APPROVAL',
              ref: post.id,
              note: `High-risk ${topic} post queued for owner approval; it stays SCHEDULED until then.`,
            });
          } else {
            base.actions.push({ kind: 'POST_PUBLISH', tier, status: 'ALREADY_QUEUED', ref: post.id });
          }
        } else {
          // No provisioned GBP posts agent: record it, never invent a write.
          base.actions.push({
            kind: 'POST_PUBLISH',
            tier,
            status: 'NO_AGENT',
            ref: post.id,
            note: 'No active GBP_POSTS agent — high-risk post stays SCHEDULED, no approval queued.',
          });
        }
        handled++;
      }
    }
    return handled;
  }

  private async resolvePostsAgent(tenantId: string, businessId: string): Promise<string | null> {
    const a = await this.prisma.client.agent.findFirst({
      where: {
        tenantId,
        code: 'GBP_POSTS',
        isActive: true,
        OR: [{ businessId: null }, { businessId }],
      },
      select: { id: true },
    });
    return a?.id ?? null;
  }

  /** A failed publish is honest: the row says FAILED + the real Google status. */
  private async markFailed(postId: string, status: string, note: string) {
    try {
      await this.prisma.client.post.update({
        where: { id: postId },
        data: { status: 'FAILED', error: `${status}: ${note}` },
      });
    } catch (e: any) {
      this.logger.warn(`Failed to mark post ${postId} FAILED: ${e?.message}`);
    }
  }

  private async report(base: PostSchedulerResult, tenantId: string, businessIds: string[]): Promise<boolean> {
    try {
      if (base.published + base.queuedForApproval + base.failed === 0) return false;
      const owner = await this.prisma.client.user.findFirst({
        where: { tenantId, role: 'TENANT_ADMIN' },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      });
      if (!owner) return false;
      const line =
        `Your team: ${base.published} scheduled post(s) published to Google` +
        (base.queuedForApproval ? `, ${base.queuedForApproval} awaiting your approval` : '') +
        (base.failed ? `, ${base.failed} could not be published` : '') +
        '.';
      await this.prisma.client.notification.create({
        data: {
          tenantId,
          userId: owner.id,
          businessId: businessIds.length === 1 ? businessIds[0] : undefined,
          type: 'AUTOPILOT_REPORT',
          title: 'Scheduled posts update',
          message: line,
          channel: 'IN_APP',
          status: 'PENDING',
        } as any,
      });
      return true;
    } catch (e: any) {
      this.logger.warn(`PostScheduler REPORT failed: ${e?.message}`);
      return false;
    }
  }
}

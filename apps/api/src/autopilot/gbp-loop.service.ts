import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AutopilotService } from './autopilot.service';
import { GbpPlanService } from './gbp-plan.service';
import { GbpReviewsPostsService } from '../integrations/gbp-reviews-posts.service';
import { ConsentService } from '../consent/consent.service';
import { ApprovalService } from '../approvals/approval.service';
import { LLMProviderService } from '../llm/llm-provider.service';
import { UsageService, VERIFIED_MODEL_RATES } from '../usage/usage.service';
import { BusinessMemoryService } from '../memory/business-memory.service';
import { CitationsService } from '../citations/citations.service';
import { BrandVoiceService } from '../content/brand-voice.service';
import { classifyReviewSentiment, isAutoPostSafe } from '../reputation/review-sentiment';

export interface GbpLoopAction {
  kind: 'REVIEW_REPLY' | 'POST_PUBLISH' | 'PROFILE_PATCH' | 'CITATION_FIX';
  tier: 'A' | 'B';
  status: string;
  /** Review externalId or Post id, depending on kind. */
  ref: string;
  note?: string;
}

export interface GbpLoopResult {
  /**
   * OK                 — acted (published and/or queued for approval)
   * PARTIAL            — acted, but at least one external write failed honestly
   * NOOP               — nothing was due
   * CONSENT_REQUIRED   — B10 guardrail: no automated-actions consent on record
   * PLAN_NOT_ACTIVE    — autopilot plan gate (P0.1)
   * DISCONNECTED       — no connected GBP; nothing observed, nothing fabricated
   * ERROR              — unexpected failure (never breaks the enclosing cycle)
   */
  status:
    | 'OK'
    | 'PARTIAL'
    | 'NOOP'
    | 'CONSENT_REQUIRED'
    | 'PLAN_NOT_ACTIVE'
    | 'DISCONNECTED'
    | 'ERROR';
  published: number;
  publishedFailed: number;
  queuedForApproval: number;
  actions: GbpLoopAction[];
  /** Tier-B approvals that were human-approved and got executed this run. */
  approvalsExecuted: GbpLoopAction[];
  memoryRecorded: boolean;
  reported: boolean;
  /** §2 item 3 — the profile-gap patch attempt this run (null when none was due). */
  profilePatch?: { status: string; fields: string[]; note?: string } | null;
  /** §2 item 4 — the citation audit this run (null when none was due). */
  citations?: {
    targets: number;
    observed: number;
    mismatch: number;
    notListed: number;
    consistencyScore: number | null;
    gated: boolean;
  } | null;
  note?: string;
}

/**
 * §2 The autonomous loop — the half of the daily cycle that ACTS.
 *
 * OBSERVE (live reviews/profile, done by the cycle) → DECIDE (two-tier, §2.2)
 * → EXECUTE (Tier A auto; Tier B owner approval) → LEARN (business memory)
 * → REPORT (one-line in-app notification to the owner).
 *
 * Guardrails, in order — tripping any of them means ZERO external writes:
 *   1. P0.1 plan gate (AutopilotService.isPlanActive)
 *   2. B10 express consent (ConsentService.automatedActionsConsent)
 *   3. connected Google Business Profile — a disconnected GBP produces no
 *      actions at all; nothing is ever fabricated.
 *
 * Tier A (no human): positive-review replies, low-risk STANDARD posts.
 * Tier B (owner one-click): negative/neutral-review replies, OFFER/EVENT
 * posts — queued as PENDING ActionApproval rows; the next run executes them
 * only after a human reached APPROVED.
 *
 * Idempotent within a day: answered reviews fall out of the open set, at most
 * one auto post per business per UTC day, and duplicate PENDING approvals are
 * detected by (agent, actionType, actionData key) before create.
 */
@Injectable()
export class GbpLoopService {
  private readonly logger = new Logger(GbpLoopService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly consent: ConsentService,
    private readonly autopilot: AutopilotService,
    private readonly gbpReviews: GbpReviewsPostsService,
    private readonly plans: GbpPlanService,
    private readonly approvals: ApprovalService,
    private readonly llm: LLMProviderService,
    private readonly usage: UsageService,
    private readonly memory: BusinessMemoryService,
    private readonly audit: AuditService,
    private readonly citations: CitationsService,
    private readonly brandVoice: BrandVoiceService,
  ) {}

  /** Run the loop for one business. Per-step failures are recorded, never thrown. */
  async runLoop(tenantId: string, businessId: string): Promise<GbpLoopResult> {
    const base: GbpLoopResult = {
      status: 'NOOP',
      published: 0,
      publishedFailed: 0,
      queuedForApproval: 0,
      actions: [],
      approvalsExecuted: [],
      memoryRecorded: false,
      reported: false,
    };

    // Guardrail 1 — P0.1: a PENDING/unpaid subscription grants nothing.
    if (!(await this.autopilot.isPlanActive(tenantId))) {
      base.status = 'PLAN_NOT_ACTIVE';
      base.note = 'Autopilot plan is not active — no autonomous actions taken.';
      return base;
    }

    // Guardrail 2 — B10 express consent for automated GBP actions.
    const consentState = await this.consent.current(tenantId);
    if (!consentState.automatedActionsConsent) {
      base.status = 'CONSENT_REQUIRED';
      base.note = 'No automated-actions consent on record (Settings → consent). No external writes.';
      return base;
    }

    // Guardrail 3 — a disconnected GBP never fabricates: nothing observed,
    // nothing acted on, no LLM spend, no drafts.
    if (!(await this.autopilot.hasGbpConnected(tenantId, businessId))) {
      base.status = 'DISCONNECTED';
      base.note = 'Google Business Profile is not connected — nothing to observe or act on.';
      return base;
    }

    try {
      const business = await this.prisma.client.business.findFirst({
        where: { tenantId, id: businessId },
      });
      if (!business) {
        base.status = 'NOOP';
        base.note = 'Business not found';
        return base;
      }

      const agents = await this.resolveAgents(tenantId, businessId);

      // EXECUTE the Tier-B approvals a human reached in the meantime.
      await this.executeApprovedActions(base, tenantId, businessId, agents);

      // DECIDE + EXECUTE on fresh observations.
      await this.handleReviews(base, tenantId, business, agents);
      await this.handleContent(base, tenantId, business, agents);
      await this.handleProfile(base, tenantId, business);
      await this.handleCitations(base, tenantId, business, agents);

      // LEARN — record the outcome; adjust the plan by settling items we did.
      base.memoryRecorded = await this.learn(base, tenantId, businessId);

      // REPORT — one line to the owner.
      base.reported = await this.report(base, tenantId, business, businessId);

      base.status = base.publishedFailed > 0 ? 'PARTIAL' : 'OK';

      await this.audit.record({
        tenantId,
        type: 'AUTOPILOT_LOOP',
        source: 'gbp-loop',
        businessId,
        payload: {
          status: base.status,
          published: base.published,
          publishedFailed: base.publishedFailed,
          queuedForApproval: base.queuedForApproval,
          approvalsExecuted: base.approvalsExecuted.length,
        },
      });
      this.logger.log(
        `Loop ${businessId}: ${base.status} published=${base.published} failed=${base.publishedFailed} queued=${base.queuedForApproval} executed=${base.approvalsExecuted.length}`,
      );
    } catch (e: any) {
      base.status = 'ERROR';
      base.note = e?.message ?? String(e);
      this.logger.error(`Loop ${businessId} failed: ${e?.message}`);
    }
    return base;
  }

  // ── Tier B: execute what a human approved ─────────────────────────────

  private async executeApprovedActions(
    base: GbpLoopResult,
    tenantId: string,
    businessId: string,
    agents: { reviews: string | null; posts: string | null },
  ) {
    for (const [actionType, agentId] of [
      ['REVIEW_REPLY', agents.reviews],
      ['POST_PUBLISH', agents.posts],
    ] as const) {
      if (!agentId) continue;
      const rows = await this.prisma.client.actionApproval.findMany({
        where: { tenantId, agentId, businessId, actionType, status: 'APPROVED' },
        orderBy: { approvedAt: 'asc' },
        take: 10,
      });
      for (const row of rows) {
        const data = this.parseActionData(row);
        const ref = String(data.reviewId ?? data.postId ?? row.id);
        const kind: GbpLoopAction['kind'] = actionType === 'REVIEW_REPLY' ? 'REVIEW_REPLY' : 'POST_PUBLISH';
        try {
          let published = false;
          let note: string | undefined;
          if (actionType === 'REVIEW_REPLY' && data.reviewId) {
            const extId = String(data.reviewId);
            // Owner approved the gated reply: mark the Review row approved,
            // then publish (publishReviewReply still honours its own guards).
            await this.gbpReviews.approveReviewReply(extId, tenantId, businessId, row.approvedBy || agentId);
            const res = await this.gbpReviews.publishReviewReply(tenantId, businessId, extId);
            published = res.published;
            note = res.note;
          } else if (actionType === 'POST_PUBLISH' && data.postId) {
            const postId = String(data.postId);
            const post = await this.prisma.client.post.findUnique({ where: { id: postId }, select: { status: true, tenantId: true } });
            if (!post || post.tenantId !== tenantId) continue; // never execute a foreign post
            if (post.status === 'PUBLISHED') {
              // Already live on Google — nothing to send; drain the approval.
              base.approvalsExecuted.push({ kind, tier: 'B', status: 'ALREADY_PUBLISHED', ref, note: 'Post already published on Google; nothing to send.' });
              await this.consumeApproval(row, true, 'already published');
              continue;
            }
            if (post.status === 'FAILED') {
              // Google already saw this post fail — don't re-send it. Drain
              // the approval so the queue clears; the owner can re-queue a
              // fresh post instead.
              base.publishedFailed++;
              base.approvalsExecuted.push({ kind, tier: 'B', status: 'SKIPPED_FAILED', ref, note: 'Post previously failed to publish; not re-sent.' });
              await this.consumeApproval(row, false, 'post was FAILED — skipped');
              continue;
            }
            // The owner's approval IS the post approval: approve whatever the
            // post is (DRAFT, SCHEDULED, …) before the Google write.
            await this.gbpReviews.approvePost(postId, tenantId, row.approvedBy || agentId);
            const res = await this.gbpReviews.publishPost(tenantId, businessId, postId);
            published = res.published;
            note = res.note;
            if (published && data.planItemId) {
              // LEARN: the plan item that drove this post is now settled.
              try {
                await this.plans.completeItem(tenantId, String(data.planItemId), 'DONE');
              } catch (ce: any) {
                this.logger.warn(`Plan item settle failed (${data.planItemId}): ${ce?.message}`);
              }
            }
          } else {
            continue; // no recognizable payload — leave the approval for a human
          }
          if (published) {
            base.published++;
            base.approvalsExecuted.push({ kind, tier: 'B', status: 'EXECUTED', ref, note });
          } else {
            base.publishedFailed++;
            base.approvalsExecuted.push({ kind, tier: 'B', status: noteStatus(note), ref, note });
          }
          await this.consumeApproval(row, published, note);
        } catch (e: any) {
          base.publishedFailed++;
          this.logger.warn(`Approval execution failed (${row.id}): ${e?.message}`);
        }
      }
    }
  }

  private async consumeApproval(row: any, success: boolean, note?: string) {
    try {
      // Consume the APPROVED authorization (→ EXECUTED) so it cannot be re-used.
      await this.approvals.consume(row.tenantId, row.agentId, row.businessId, row.actionType);
      // Record the observed outcome. `verify` transitions EXECUTED → VERIFIED
      // (the loop runs as a system actor; callerTenantId = the row's tenant).
      await this.approvals.verify(row.id, row.tenantId, true, { success, note });
    } catch {
      // TTL/expiry or transition errors keep the row APPROVED — retried next
      // run; never break the loop over a bookkeeping failure.
    }
  }

  // ── Reviews: Tier A auto-reply, Tier B owner approval ─────────────────

  private async handleReviews(
    base: GbpLoopResult,
    tenantId: string,
    business: any,
    agents: { reviews: string | null; posts: string | null },
  ) {
    // Open = no response on record AND no pending draft (idempotent per run).
    const open = await this.prisma.client.review.findMany({
      where: {
        tenantId,
        businessId: business.id,
        platform: 'GOOGLE',
        response: null,
        respondedAt: null,
        aiReplyDraft: null,
      },
      orderBy: { publishedAt: 'asc' },
      take: 5,
    });
    for (const review of open) {
      const ratingHigh = review.rating != null && review.rating >= 4;
      // §2 item 1 — Tier A (auto-post) requires the review TEXT to carry no
      // negative signal: a 5★ "terrible, never again" is held for the owner
      // instead of getting an auto "thank you for the kind words!" post.
      const sentiment = classifyReviewSentiment(review.text);
      const tier: 'A' | 'B' = ratingHigh && isAutoPostSafe(sentiment) ? 'A' : 'B';
      // Pass the derived label through so the reply tone matches the actual
      // text (a 5★-but-negative review gets an apologetic draft, not a
      // "thank you for the kind words" draft).
      const draft = await this.draftReply(base, tenantId, business, { ...review, sentiment: sentiment.sentiment });
      if (draft == null) continue; // LLM unavailable and no safe canned text — skip honestly

      if (tier === 'A') {
        // draft → approve (the agent IS the approval for low-risk) → publish.
        await this.gbpReviews.requestReviewReply(tenantId, business.id, review.externalId, draft);
        await this.gbpReviews.approveReviewReply(review.externalId, tenantId, business.id, agents.reviews || 'REVIEW_MANAGEMENT');
        const res = await this.gbpReviews.publishReviewReply(tenantId, business.id, review.externalId);
        if (res.published) {
          base.published++;
          base.actions.push({ kind: 'REVIEW_REPLY', tier: 'A', status: 'PUBLISHED', ref: review.externalId, note: res.note });
        } else {
          base.publishedFailed++;
          base.actions.push({ kind: 'REVIEW_REPLY', tier: 'A', status: res.status, ref: review.externalId, note: res.note });
        }
      } else {
        // Negative/neutral: DRAFT ONLY. The Review row stays unapproved so
        // publishReviewReply's own guard holds until the owner one-click
        // approves the ActionApproval — never silent, never auto-posted.
        await this.gbpReviews.requestReviewReply(tenantId, business.id, review.externalId, draft);
        if (agents.reviews) {
          const existing = await this.prisma.client.actionApproval.findMany({
            where: { tenantId, agentId: agents.reviews, businessId: business.id, actionType: 'REVIEW_REPLY', status: 'PENDING' },
            select: { actionData: true },
          });
          const dup = existing.some((a) => this.parseActionData(a).reviewId === review.externalId);
          if (!dup) {
            await this.approvals.create(tenantId, {
              agentId: agents.reviews,
              businessId: business.id,
              actionType: 'REVIEW_REPLY',
              actionData: { reviewId: review.externalId, draft, rating: review.rating },
              reason: `Negative/neutral Google review (${review.rating}★, "${truncate(review.text, 80)}") — reply drafted, needs owner approval before posting.`,
              riskLevel: 'HIGH',
            });
            base.queuedForApproval++;
            base.actions.push({ kind: 'REVIEW_REPLY', tier: 'B', status: 'PENDING_APPROVAL', ref: review.externalId });
          } else {
            base.actions.push({ kind: 'REVIEW_REPLY', tier: 'B', status: 'ALREADY_QUEUED', ref: review.externalId });
          }
        } else {
          // No reputation agent provisioned: the draft sits on the Review row
          // (visible in the dashboard) instead of a phantom approval.
          base.actions.push({ kind: 'REVIEW_REPLY', tier: 'B', status: 'DRAFTED', ref: review.externalId, note: 'No reputation agent — review in drafts, no approval queued' });
        }
      }
    }
  }

  /**
   * LLM draft with an honest fallback: when no provider key is configured or
   * the call fails, a short canned reply (business name only, no claims, no
   * data) is used instead of inventing specifics. `null` = skip entirely.
   */
  private async draftReply(
    base: GbpLoopResult,
    tenantId: string,
    business: any,
    review: { externalId: string; rating: number; text: string | null; authorName: string | null; sentiment?: string | null },
  ): Promise<string | null> {
    // Tone follows the SENTIMENT label when one is persisted (from the sync
    // classifier), else falls back to the star rating. A 5★ review that the
    // text-classifier read as negative is never written as a "kind words"
    // thank-you.
    const positive =
      review.sentiment != null ? review.sentiment === 'POSITIVE' : (review.rating != null && review.rating >= 4);
    const system = positive
      ? 'You write short, warm Google Business Profile replies from the business owner. Max 2 sentences, no promises, no invented details. Always thank the reviewer.'
      : 'You write short, professional, apologetic Google Business Profile replies for negative/neutral reviews. Max 2 sentences. Take responsibility, invite the customer to contact the business directly, never promise refunds or outcomes you do not know. No invented details.';
    const user = `Business: ${business.name}. Review (${review.rating} stars): "${review.text?.slice(0, 400) ?? ''}". Write the reply.`;
    const out = await this.generateText(base, tenantId, system, user, 'REVIEW_MANAGEMENT');
    if (out?.ok && out.text) return out.text;
    return positive
      ? `Thank you for the kind words! We're glad you had a good experience at ${business.name} and look forward to seeing you again.`
      : `Thank you for the honest feedback — we're sorry your experience fell short. Please reach out to ${business.name} directly and we will make it right.`;
  }

  // ── Content: cadence post (one per business per UTC day) ─────────────

  private async handleContent(
    base: GbpLoopResult,
    tenantId: string,
    business: any,
    agents: { reviews: string | null; posts: string | null },
  ) {
    // Cadence gate: the plan's today-slice decides whether a CONTENT move is
    // due at all — the loop acts on the plan, not on vibes.
    const plan = await this.plans.getPlan(tenantId, business.id);
    const dueContent = (plan?.today ?? []).filter((i) => i.lever === 'CONTENT' && i.status === 'PLANNED');
    if (dueContent.length === 0) return;

    // One auto post per business per UTC day (idempotent).
    const dayStart = new Date();
    dayStart.setUTCHours(0, 0, 0, 0);
    const already = await this.prisma.client.post.count({
      where: { tenantId, businessId: business.id, createdAt: { gte: dayStart } },
    });
    if (already > 0) return;

    const target = dueContent[0];
    const strategy = (business.strategy as Record<string, unknown> | null) ?? {};

    // Quality 3 — resolve the business's brand voice (deterministic: derived
    // from businessType + primaryGoal, with an owner brandVoice override
    // respected) and use it to shape the prompt. No LLM here; the voice is a
    // fixed curated matrix, never invented per request.
    const voice = this.brandVoice.resolveVoice(business);
    const out = await this.generateText(
      base,
      tenantId,
      this.brandVoice.promptForVoice(voice, business),
      `Playbook cadence: ${strategy.cadence || 'a few posts a week'}. Today's planned move: ${target.title}${target.target ? ` — target: ${target.target}` : ''}. Write one post (a useful tip or availability update, no offers/promotions).`,
      'GBP_POSTS',
    );
    if (!out?.ok || !out.text) {
      // No LLM = no invented content: record the miss, move on.
      base.actions.push({ kind: 'POST_PUBLISH', tier: 'A', status: 'CONTENT_UNAVAILABLE', ref: target.id, note: out?.error });
      return;
    }

    // Quality 3 — score the draft against the voice BEFORE it can
    // auto-publish. The scorer is pure (real text measurements, no invented
    // numbers). A draft below the bar is NOT auto-published: it is created as
    // a DRAFT and left for the owner to review. The plan item only settles on
    // a published post, so a held draft re-tries on the next run.
    const scored = this.brandVoice.scoreContent(out.text, voice, { city: business.city, planItemTitle: target.title });
    const draft = await this.gbpReviews.createPostDraft(tenantId, business.id, out.text, 'TIP');
    if (!scored.passed) {
      base.actions.push({
        kind: 'POST_PUBLISH',
        tier: 'B',
        status: 'QUALITY_GATE',
        ref: draft.postId,
        note: `Voice "${voice.label}" gate: score ${scored.score}/100 (${(scored.checks.filter((c) => !c.pass).map((c) => c.name).join(', ') || 'no failing checks')}). Kept as a DRAFT for owner review — not auto-published.`,
      });
      return;
    }

    // Low-risk topic (TIP/availability) that cleared the voice gate: the owner
    // already consented to automated actions (B10) → auto-approve + publish.
    // Offers/events stay gated and are NOT generated here.
    await this.gbpReviews.approvePost(draft.postId, tenantId, agents.posts || 'GBP_POSTS');
    const res = await this.gbpReviews.publishPost(tenantId, business.id, draft.postId);
    if (res.published) {
      base.published++;
      base.actions.push({ kind: 'POST_PUBLISH', tier: 'A', status: 'PUBLISHED', ref: draft.postId, note: res.note });
      // LEARN hook: the plan item that drove this move is settled.
      try {
        await this.plans.completeItem(tenantId, target.id, 'DONE');
      } catch (e: any) {
        this.logger.warn(`Plan item settle failed (${target.id}): ${e?.message}`);
      }
    } else {
      base.publishedFailed++;
      base.actions.push({ kind: 'POST_PUBLISH', tier: 'A', status: res.status, ref: draft.postId, note: res.note });
    }
  }

  // ── Profile: close completeness gaps with customer-provided values ────

  /**
   * §2 item 3. Only acts when a GBP_COMPLETENESS plan item is due today, on
   * top of a REAL profile audit (an unavailable/failed audit means "no
   * observation" → no write, mirroring the disconnected-GBP rule). The
   * patchable subset is website / primaryPhone / description — the only gaps
   * we hold customer-provided values for. Higher-risk gaps (categories,
   * hours, address) stay recommendations, never auto-writes. A fully
   * complete profile settles the due item instead of writing anything.
   */
  private async handleProfile(
    base: GbpLoopResult,
    tenantId: string,
    business: any,
  ) {
    const plan = await this.plans.getPlan(tenantId, business.id);
    const due = (plan?.today ?? []).find((i) => i.lever === 'GBP_COMPLETENESS' && i.status === 'PLANNED');
    if (!due) return;

    const audit = await this.prisma.client.profileAudit.findFirst({
      where: { tenantId, businessId: business.id },
      orderBy: { createdAt: 'desc' },
    });
    // No real observation → no action, and the item stays PLANNED for the
    // next day the audit can actually run.
    if (!audit || (audit.status !== 'COMPLETED' && audit.status !== 'PARTIAL')) {
      base.profilePatch = { status: 'AUDIT_UNAVAILABLE', fields: [] };
      return;
    }

    const missing: string[] = Array.isArray(audit.missingFields)
      ? ((audit.missingFields as unknown[]) as string[])
      : [];
    if (missing.length === 0 || (audit.completionScore ?? 0) >= 100) {
      // Already complete (or just closed since the plan was built): settle
      // the due item so the plan progresses.
      base.profilePatch = { status: 'ALREADY_COMPLETE', fields: [] };
      base.actions.push({ kind: 'PROFILE_PATCH', tier: 'A', status: 'ALREADY_COMPLETE', ref: due.id });
      try {
        await this.plans.completeItem(tenantId, due.id, 'DONE');
      } catch (e: any) {
        this.logger.warn(`Plan item settle failed (${due.id}): ${e?.message}`);
      }
      return;
    }

    // Map missing gaps → the customer-provided values we actually have.
    const patch: { website?: string; primaryPhone?: string; description?: string } = {};
    if (missing.includes('website') && business.website) patch.website = business.website;
    if (missing.includes('primaryPhone') && business.phone) patch.primaryPhone = business.phone;
    if (missing.includes('description') && business.description) patch.description = business.description;

    if (!patch.website && !patch.primaryPhone && !patch.description) {
      // Gaps exist, but every patchable one has no customer value yet →
      // honest skip (the owner can fill website/phone/description on the
      // business record; categories/hours are recommendation items).
      base.profilePatch = { status: 'NO_VALUES_FOR_GAPS', fields: missing };
      base.actions.push({ kind: 'PROFILE_PATCH', tier: 'A', status: 'NO_VALUES_FOR_GAPS', ref: due.id, note: `Gaps: ${missing.join(', ')} — no customer-provided values to write` });
      return;
    }

    const res = await this.gbpReviews.patchProfileFields(tenantId, business.id, patch);
    base.profilePatch = { status: res.status, fields: res.fields, note: res.note };
    base.actions.push({ kind: 'PROFILE_PATCH', tier: 'A', status: res.status, ref: due.id, note: res.note });
    if (res.applied) {
      base.published++;
      // The audit re-scores on the next cycle; settle the driving item now
      // and record the outcome in memory (LEARN).
      try {
        await this.plans.completeItem(tenantId, due.id, 'DONE');
        await this.memory.record({
          tenantId,
          businessId: business.id,
          category: 'performance',
          key: `profile_patch_${new Date().toISOString().slice(0, 10)}`,
          value: { appliedFields: res.fields, auditCompletion: audit.completionScore ?? null },
          source: 'AI_DERIVED',
          confidence: 0.7,
          ttlDays: 30,
        });
      } catch (e: any) {
        this.logger.warn(`Profile-patch LEARN failed (${due.id}): ${e?.message}`);
      }
    } else {
      base.publishedFailed++;
    }
  }

  // ── Citations: NAP reconciliation across directories (§2 item 4) ──────

  /**
   * §2 item 4 / §5.4. Only acts when a CITATIONS plan item is due today.
   *
   *   - Baselines are seeded for the business type's targeted directories
   *     (deterministic, the curated tiered list — no invented targets).
   *   - The audit checks each row through the configured directory source.
   *     With the default GATED source nothing is observed: the run reports
   *     `gated: true`, the plan item STAYS PLANNED (an item is never
   *     settled on unobserved data), and owner confirmations are the path
   *     to real data.
   *   - When a live source IS configured: a fully consistent observation set
   *     settles the item (LEARN); otherwise one Tier-B CITATION_FIX
   *     approval is queued per business (deduped) — fixes are never made
   *     silently against third-party directories.
   */
  private async handleCitations(
    base: GbpLoopResult,
    tenantId: string,
    business: any,
    agents: { reviews: string | null; posts: string | null },
  ) {
    const plan = await this.plans.getPlan(tenantId, business.id);
    const due = (plan?.today ?? []).find((i) => i.lever === 'CITATIONS' && i.status === 'PLANNED');
    if (!due) return;

    let audit;
    try {
      audit = await this.citations.audit(tenantId, business);
    } catch (e: any) {
      base.citations = { targets: 0, observed: 0, mismatch: 0, notListed: 0, consistencyScore: null, gated: true };
      base.actions.push({ kind: 'CITATION_FIX', tier: 'A', status: 'AUDIT_ERROR', ref: due.id, note: e?.message });
      return;
    }

    base.citations = {
      targets: audit.targets,
      observed: audit.observed,
      mismatch: audit.mismatch,
      notListed: audit.notListed,
      consistencyScore: audit.consistencyScore,
      gated: audit.gated,
    };

    // GATED / nothing observed: report honestly, do NOT settle the item,
    // do not queue a fix (we have no evidence of a mismatch to fix).
    if (audit.gated && audit.observed === 0) {
      base.actions.push({
        kind: 'CITATION_FIX',
        tier: 'A',
        status: 'GATED',
        ref: due.id,
        note: 'Citation checks are GATED (no directory source configured). No observations — nothing settled, nothing fabricated.',
      });
      return;
    }

    // All observed directories match: the citation lever is done.
    if (audit.observed > 0 && audit.mismatch === 0 && audit.notListed === 0) {
      base.actions.push({ kind: 'CITATION_FIX', tier: 'A', status: 'ALL_CONSISTENT', ref: due.id, note: `NAP consistent on ${audit.observed} observed directories (${audit.consistencyScore}%)` });
      try {
        await this.plans.completeItem(tenantId, due.id, 'DONE');
        await this.memory.record({
          tenantId,
          businessId: business.id,
          category: 'performance',
          key: `citations_${new Date().toISOString().slice(0, 10)}`,
          value: { consistencyScore: audit.consistencyScore, observed: audit.observed, listed: audit.listed },
          source: 'AI_DERIVED',
          confidence: 0.7,
          ttlDays: 30,
        });
      } catch (e: any) {
        this.logger.warn(`Citations LEARN failed (${due.id}): ${e?.message}`);
      }
      return;
    }

    // Live findings: queue a Tier-B owner approval (directory listings are
    // third-party writes — the owner confirms which fixes to apply).
    const findings = audit.rows.filter((r) => r.observed && (r.status === 'MISMATCH' || r.status === 'NOT_LISTED'));
    const agentId = agents.reviews || agents.posts; // fall back to any provisioned L2 agent
    if (agentId && findings.length > 0) {
      const dup = await this.prisma.client.actionApproval.findMany({
        where: { tenantId, agentId, businessId: business.id, actionType: 'CITATION_FIX', status: 'PENDING' },
      });
      if (dup.length === 0) {
        await this.approvals.create(tenantId, {
          agentId,
          businessId: business.id,
          actionType: 'CITATION_FIX',
          actionData: {
            planItemId: due.id,
            consistencyScore: audit.consistencyScore,
            observed: audit.observed,
            findings: findings.map((f) => ({
              directoryId: f.directoryId,
              directoryName: f.directoryName,
              status: f.status,
              mismatches: f.mismatches,
            })),
          },
          reason: `NAP citation audit: ${audit.mismatch} mismatch(es) + ${audit.notListed} missing listing(s) across ${audit.observed} observed directories (consistency ${audit.consistencyScore}%). Owner picks which directory fixes to apply.`,
          riskLevel: 'MEDIUM',
        });
        base.queuedForApproval++;
        base.actions.push({ kind: 'CITATION_FIX', tier: 'B', status: 'PENDING_APPROVAL', ref: due.id, note: `${findings.length} finding(s) — owner approval queued` });
      } else {
        base.actions.push({ kind: 'CITATION_FIX', tier: 'B', status: 'ALREADY_QUEUED', ref: due.id });
      }
    } else {
      // No L2 agent provisioned: record the findings as a recommendation
      // instead of a phantom approval.
      base.actions.push({
        kind: 'CITATION_FIX',
        tier: 'B',
        status: 'NO_AGENT',
        ref: due.id,
        note: `${findings.length} finding(s) recorded but no L2 agent provisioned — owner can confirm listings via the citations endpoint`,
      });
    }
  }

  // ── LEARN ──────────────────────────────────────────────────────────────

  private async learn(base: GbpLoopResult, tenantId: string, businessId: string): Promise<boolean> {
    try {
      const key = `last_loop_${new Date().toISOString().slice(0, 10)}`;
      await this.memory.record({
        tenantId,
        businessId,
        category: 'performance',
        key,
        value: {
          status: base.status,
          published: base.published,
          publishedFailed: base.publishedFailed,
          queuedForApproval: base.queuedForApproval,
          approvalsExecuted: base.approvalsExecuted.length,
        },
        source: 'AI_DERIVED',
        confidence: 0.6,
        ttlDays: 30,
      });
      return true;
    } catch (e: any) {
      this.logger.warn(`Loop LEARN failed (${businessId}): ${e?.message}`);
      return false;
    }
  }

  // ── REPORT ─────────────────────────────────────────────────────────────

  private async report(
    base: GbpLoopResult,
    tenantId: string,
    business: any,
    businessId: string,
  ): Promise<boolean> {
    try {
      if (base.published + base.queuedForApproval + base.approvalsExecuted.length === 0) return false;
      const owner = await this.prisma.client.user.findFirst({
        where: { tenantId, role: 'TENANT_ADMIN' },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      });
      if (!owner) return false;
      const line =
        `Your team on ${business.name}: ${base.published} auto-published` +
        (base.queuedForApproval ? `, ${base.queuedForApproval} awaiting your approval` : '') +
        (base.approvalsExecuted.length ? `, ${base.approvalsExecuted.length} of your approvals executed` : '') +
        '.';
      await this.prisma.client.notification.create({
        data: {
          tenantId,
          userId: owner.id,
          businessId,
          type: 'AUTOPILOT_REPORT',
          title: 'WalkIn daily update',
          message: line,
          channel: 'IN_APP',
          status: 'PENDING',
        } as any,
      });
      return true;
    } catch (e: any) {
      this.logger.warn(`Loop REPORT failed (${businessId}): ${e?.message}`);
      return false;
    }
  }

  // ── helpers ────────────────────────────────────────────────────────────

  /**
   * Resolve the acting agents (approval rows carry an agentId; tenant-level
   * agents have businessId null). Missing agents degrade Tier B to "draft
   * only" — recorded honestly, never faked.
   */
  private async resolveAgents(
    tenantId: string,
    businessId: string,
  ): Promise<{ reviews: string | null; posts: string | null }> {
    const find = async (code: string) => {
      const a = await this.prisma.client.agent.findFirst({
        where: { tenantId, code, isActive: true, OR: [{ businessId: null }, { businessId }] },
        select: { id: true },
      });
      return a?.id ?? null;
    };
    return { reviews: await find('REVIEW_MANAGEMENT'), posts: await find('GBP_POSTS') };
  }

  private parseActionData(row: { actionData: any }): Record<string, unknown> {
    try {
      return (typeof row.actionData === 'string' ? JSON.parse(row.actionData || '{}') : row.actionData) || {};
    } catch {
      return {};
    }
  }

  private async generateText(
    base: GbpLoopResult,
    tenantId: string,
    system: string,
    user: string,
    agentCode: string,
  ): Promise<{ ok: boolean; text?: string; error?: string } | null> {
    const out = await this.llm.generateText({ system, user, agentCode });
    // Meter real spend whenever tokens were actually used.
    const tokens = (out.inputTokens ?? 0) + (out.outputTokens ?? 0);
    if (tokens > 0) {
      const rates = VERIFIED_MODEL_RATES[out.model ?? ''];
      const cost = rates ? ((out.inputTokens ?? 0) * rates.input + (out.outputTokens ?? 0) * rates.output) / 1e6 : (tokens * 6.25) / 1e6;
      try {
        await this.usage.record('AI_EXECUTION', tenantId, {
          amount: tokens,
          cost,
          resourceType: 'gbp-loop',
          metadata: { model: out.model, agentCode },
        });
      } catch (e: any) {
        this.logger.warn(`Usage metering failed: ${e?.message}`);
      }
    }
    return out;
  }
}

function truncate(s: string | null, n: number): string {
  if (!s) return '';
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

/** Derive an honest status string for a failed external write, from its note. */
function noteStatus(note?: string): string {
  if (note?.includes('not been approved') || note?.includes('APPROVAL_REQUIRED')) return 'APPROVAL_REQUIRED';
  if (note?.includes('Not Connected') || note?.includes('TOKEN_UNAVAILABLE')) return 'TOKEN_UNAVAILABLE';
  if (note?.includes('403') || note?.includes('Permission')) return 'PERMISSION_DENIED';
  return 'PUBLISH_FAILED';
}

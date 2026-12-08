import { GbpLoopService } from '../src/autopilot/gbp-loop.service';
import { BrandVoiceService } from '../src/content/brand-voice.service';

// Hand-instantiated loop with mocked guardrail services + a mock Prisma and a
// mock GBP write service. No @nestjs/testing, no live Google (matches the
// other API specs). The invariants under test:
//   - tripping any guardrail (plan / consent / connection) → ZERO GBP writes
//   - Tier A (positive review / low-risk post) publishes without a human
//   - Tier B (negative review) is DRAFT + PENDING approval, NEVER auto-posted
//   - an APPROVED approval row gets executed + consumed (no re-use)
//   - no LLM key → no invented content; real LLM tokens are metered

const T = 'tenant1';
const B = 'business1';

function makeDeps(overrides: any = {}) {
  const calls: Record<string, jest.Mock> = {};
  // Mirrors the other API specs: non-function defaults are resolved values,
  // function implementations are wired via mockImplementation.
  const fn = (name: string, value?: any) => {
    calls[name] =
      typeof value === 'function' ? jest.fn(value) : jest.fn().mockResolvedValue(value);
    return calls[name];
  };

  const prisma: any = {
    client: {
      business: {
        findFirst: fn('business.findFirst', overrides.business ?? {
          id: B,
          tenantId: T,
          name: 'Test Co',
          category: 'Pet Grooming',
          city: 'Gurgaon',
          industry: 'PET_SERVICES',
          website: 'https://testco.example',
          phone: '+91-11-12345678',
          description: 'Friendly pet grooming in Gurgaon',
          strategy: null,
        }),
      },
      agent: { findFirst: fn('agent.findFirst', overrides.agent ?? null) },
      review: { findMany: fn('review.findMany', overrides.openReviews ?? []) },
      post: {
        count: fn('post.count', overrides.postCount ?? 0),
        findUnique: fn('post.findUnique', 'scheduledPost' in overrides ? overrides.scheduledPost : null),
      },
      actionApproval: {
        findMany: fn('approval.findMany', overrides.approvedRows ?? []),
        create: fn('approval.create', () => ({ id: 'appr_new' })),
      },
      user: { findFirst: fn('user.findFirst', overrides.owner ?? { id: 'owner1' }) },
      notification: { create: fn('notification.create') },
      event: { create: fn('event.create') },
      businessMemory: { upsert: fn('memory.upsert') },
      profileAudit: { findFirst: fn('profileAudit.findFirst', overrides.audit ?? null) },
    },
  };

  const consent = { current: fn('consent.current', overrides.consent ?? { automatedActionsConsent: true }) };
  const autopilot = {
    isPlanActive: fn('planActive', overrides.planActive ?? true),
    hasGbpConnected: fn('gbpConnected', overrides.connected ?? true),
  };
  const gbpReviews: any = {
    requestReviewReply: fn('reqReply'),
    approveReviewReply: fn('approveReply', () => ({ approved: true })),
    publishReviewReply: fn('pubReply', overrides.pubReply ?? { published: true, approved: true, status: 'PUBLISHED', note: 'Reply posted' }),
    createPostDraft: fn('postDraft', () => ({ postId: 'post1', status: 'DRAFT' })),
    approvePost: fn('approvePost', () => ({ approved: true })),
    publishPost: fn('pubPost', overrides.pubPost ?? { published: true, approved: true, status: 'PUBLISHED', note: 'Post published' }),
    patchProfileFields: fn('patchProfile', overrides.patchProfile ?? {
      applied: true,
      status: 'APPLIED',
      fields: ['businessInformation.website'],
      note: 'Profile fields written: businessInformation.website.',
    }),
  };
  const plans = { getPlan: fn('plan.get', overrides.plan ?? null), completeItem: fn('plan.complete') };
  const approvals = {
    create: fn('appr.create', () => ({ id: 'appr_new', status: 'PENDING' })),
    consume: fn('appr.consume', () => ({ id: 'appr_new', status: 'EXECUTED' })),
    verify: fn('appr.verify', () => ({ id: 'appr_new', status: 'VERIFIED' })),
  };
  const llm = {
    generateText: fn('llm', overrides.llm ?? { ok: true, text: 'Generated reply text', model: 'gpt-4o', inputTokens: 10, outputTokens: 20 }),
  };
  const usage = { record: fn('usage.record', () => ({ id: 'ur1' })) };
  const memory = { record: fn('memory.record') };
  const audit = { record: fn('audit.record') };
  const citations = {
    audit: fn('citation.audit', overrides.citationAudit ?? {
      businessId: B,
      businessType: 'HYPER_LOCAL',
      sourceConfigured: false,
      targets: 4,
      observed: 0,
      listed: 0,
      mismatch: 0,
      notListed: 0,
      consistencyScore: null,
      gated: true,
      rows: [],
      note: 'GATED',
    }),
  };

  const brandVoice = new BrandVoiceService();
  const svc = new GbpLoopService(
    prisma,
    consent as any,
    autopilot as any,
    gbpReviews,
    plans as any,
    approvals as any,
    llm as any,
    usage as any,
    memory as any,
    audit as any,
    citations as any,
    brandVoice,
  );
  return { svc, calls, prisma, gbpReviews, plans, approvals, llm, usage, citations, brandVoice };
}

const POSITIVE = { id: 'r1', externalId: 'gpos', rating: 5, text: 'Loved it', authorName: 'A' };
const NEGATIVE = { id: 'r2', externalId: 'gneg', rating: 2, text: 'Rude staff', authorName: 'B' };
// DoD #3 guard fixture: a HIGH-STAR review whose TEXT is negative. The rating
// alone would say "auto-post a thank-you", but the text classifier must hold
// it for the owner instead of silently posting a "kind words" reply.
const HIGH_STAR_NEGATIVE_TEXT = { id: 'r5', externalId: 'g5neg', rating: 5, text: 'Gave 5 stars but the grooming was terrible, will never come back.', authorName: 'C' };

afterEach(() => jest.clearAllMocks());

describe('GbpLoopService honesty (mocked, no live Google)', () => {
  it('guardrail 1: plan not active → PLAN_NOT_ACTIVE, zero GBP calls', async () => {
    const { svc, calls } = makeDeps({ planActive: false, openReviews: [POSITIVE, NEGATIVE] });
    const r = await svc.runLoop(T, B);
    expect(r.status).toBe('PLAN_NOT_ACTIVE');
    expect(r.published + r.queuedForApproval).toBe(0);
    expect(calls['reqReply']).not.toHaveBeenCalled();
    expect(calls['pubReply']).not.toHaveBeenCalled();
    expect(calls['postDraft']).not.toHaveBeenCalled();
  });

  it('guardrail 2: no B10 consent → CONSENT_REQUIRED, zero GBP calls', async () => {
    const { svc, calls } = makeDeps({ consent: { automatedActionsConsent: false }, openReviews: [POSITIVE, NEGATIVE] });
    const r = await svc.runLoop(T, B);
    expect(r.status).toBe('CONSENT_REQUIRED');
    expect(calls['reqReply']).not.toHaveBeenCalled();
    expect(calls['pubReply']).not.toHaveBeenCalled();
    expect(calls['postDraft']).not.toHaveBeenCalled();
  });

  it('guardrail 3: disconnected GBP → DISCONNECTED, nothing fabricated', async () => {
    const { svc, calls } = makeDeps({ connected: false, openReviews: [POSITIVE] });
    const r = await svc.runLoop(T, B);
    expect(r.status).toBe('DISCONNECTED');
    expect(calls['llm']).not.toHaveBeenCalled();
    expect(calls['reqReply']).not.toHaveBeenCalled();
    expect(calls['postDraft']).not.toHaveBeenCalled();
  });

  it('Tier A: positive open review is drafted → approved → published (no human)', async () => {
    const { svc, gbpReviews } = makeDeps({ openReviews: [POSITIVE] });
    const r = await svc.runLoop(T, B);
    expect(r.status).toBe('OK');
    expect(r.published).toBe(1);
    expect(gbpReviews.requestReviewReply).toHaveBeenCalledWith(T, B, 'gpos', expect.any(String));
    expect(gbpReviews.approveReviewReply).toHaveBeenCalled();
    expect(gbpReviews.publishReviewReply).toHaveBeenCalledWith(T, B, 'gpos');
    expect(r.actions.find((a) => a.ref === 'gpos')?.status).toBe('PUBLISHED');
  });

  it('Tier B: negative review is DRAFT + PENDING approval, NEVER auto-posted', async () => {
    const { svc, gbpReviews, approvals } = makeDeps({
      openReviews: [NEGATIVE],
      agent: { id: 'agent_rev', code: 'REVIEW_MANAGEMENT' },
    });
    const r = await svc.runLoop(T, B);
    expect(r.queuedForApproval).toBe(1);
    // draft persisted…
    expect(gbpReviews.requestReviewReply).toHaveBeenCalledWith(T, B, 'gneg', expect.any(String));
    // …but no human approval and no publish happened
    expect(gbpReviews.approveReviewReply).not.toHaveBeenCalled();
    expect(gbpReviews.publishReviewReply).not.toHaveBeenCalled();
    // owner one-click approval row queued with the draft + context
    expect(approvals.create).toHaveBeenCalledWith(
      T,
      expect.objectContaining({
        agentId: 'agent_rev',
        businessId: B,
        actionType: 'REVIEW_REPLY',
        riskLevel: 'HIGH',
        actionData: expect.objectContaining({ reviewId: 'gneg', rating: 2 }),
      }),
    );
  });

  it('DoD#3 guard: a HIGH-STAR review with NEGATIVE text is held for the owner (Tier B), never auto-posted', async () => {
    const { svc, gbpReviews, approvals } = makeDeps({
      openReviews: [HIGH_STAR_NEGATIVE_TEXT],
      agent: { id: 'agent_rev', code: 'REVIEW_MANAGEMENT' },
    });
    const r = await svc.runLoop(T, B);
    // The 5★ rating alone would have auto-published; the negative text must
    // override it: nothing is published…
    expect(r.published).toBe(0);
    expect(gbpReviews.approveReviewReply).not.toHaveBeenCalled();
    expect(gbpReviews.publishReviewReply).not.toHaveBeenCalled();
    // …and it lands as an owner-approval (Tier B) with the rating preserved.
    expect(r.queuedForApproval).toBe(1);
    expect(gbpReviews.requestReviewReply).toHaveBeenCalledWith(T, B, 'g5neg', expect.any(String));
    expect(approvals.create).toHaveBeenCalledWith(
      T,
      expect.objectContaining({
        agentId: 'agent_rev',
        actionType: 'REVIEW_REPLY',
        actionData: expect.objectContaining({ reviewId: 'g5neg', rating: 5 }),
      }),
    );
  });

  it('Tier B execution: an APPROVED approval gets executed + consumed (no re-use)', async () => {
    const { svc, gbpReviews, approvals } = makeDeps({
      agent: { id: 'agent_rev' },
      approvedRows: [
        {
          id: 'appr1',
          tenantId: T,
          agentId: 'agent_rev',
          businessId: B,
          actionType: 'REVIEW_REPLY',
          approvedBy: 'owner1',
          createdAt: new Date(),
          actionData: { reviewId: 'gneg', draft: 'We are sorry.', rating: 2 },
        },
      ],
      pubReply: { published: true, approved: true, status: 'PUBLISHED', note: 'Reply posted' },
    });
    const r = await svc.runLoop(T, B);
    expect(r.approvalsExecuted).toHaveLength(1);
    expect(r.approvalsExecuted[0].status).toBe('EXECUTED');
    expect(gbpReviews.approveReviewReply).toHaveBeenCalledWith('gneg', T, B, 'owner1');
    expect(gbpReviews.publishReviewReply).toHaveBeenCalledWith(T, B, 'gneg');
    expect(approvals.consume).toHaveBeenCalledWith(T, 'agent_rev', B, 'REVIEW_REPLY');
  });

  it('Tier B execution: an APPROVED post-approval for a SCHEDULED post approves + publishes it (§10 hand-off)', async () => {
    const { svc, gbpReviews, approvals } = makeDeps({
      agent: { id: 'agent_post', code: 'GBP_POSTS' },
      approvedRows: [
        {
          id: 'appr2',
          tenantId: T,
          agentId: 'agent_post',
          businessId: B,
          actionType: 'POST_PUBLISH',
          approvedBy: 'owner1',
          createdAt: new Date(),
          actionData: { postId: 'post_sched', topic: 'OFFER', scheduledAt: null },
        },
      ],
      scheduledPost: { id: 'post_sched', status: 'SCHEDULED', tenantId: T },
      pubPost: { published: true, approved: true, status: 'PUBLISHED', note: 'Post published' },
    });
    const r = await svc.runLoop(T, B);
    // The owner's approval is treated as the post approval — a SCHEDULED post
    // is approved + published (old code only handled DRAFT → APPROVAL_REQUIRED).
    expect(gbpReviews.approvePost).toHaveBeenCalledWith('post_sched', T, 'owner1');
    expect(gbpReviews.publishPost).toHaveBeenCalledWith(T, B, 'post_sched');
    expect(r.approvalsExecuted).toHaveLength(1);
    expect(r.approvalsExecuted[0].status).toBe('EXECUTED');
    expect(approvals.consume).toHaveBeenCalledWith(T, 'agent_post', B, 'POST_PUBLISH');
  });

  it('Tier B execution: a FAILED post is NOT re-sent to Google on an approval', async () => {
    const { svc, gbpReviews } = makeDeps({
      agent: { id: 'agent_post', code: 'GBP_POSTS' },
      approvedRows: [
        {
          id: 'appr3',
          tenantId: T,
          agentId: 'agent_post',
          businessId: B,
          actionType: 'POST_PUBLISH',
          approvedBy: 'owner1',
          createdAt: new Date(),
          actionData: { postId: 'post_fail', topic: 'OFFER' },
        },
      ],
      scheduledPost: { id: 'post_fail', status: 'FAILED', tenantId: T },
      pubPost: { published: true, approved: true, status: 'PUBLISHED', note: 'Post published' },
    });
    await svc.runLoop(T, B);
    expect(gbpReviews.approvePost).not.toHaveBeenCalled();
    expect(gbpReviews.publishPost).not.toHaveBeenCalled();
  });

  it('content: due CONTENT plan item → LLM draft → auto-publish + plan item settled', async () => {
    const planToday = [{ id: 'item_c', lever: 'CONTENT', status: 'PLANNED', title: 'Publish a tip post', target: 'on-profile tip' }];
    const { svc, gbpReviews, plans } = makeDeps({ plan: { today: planToday }, agent: { id: 'agent_post', code: 'GBP_POSTS' }, postCount: 0 });
    const r = await svc.runLoop(T, B);
    expect(r.published).toBe(1);
    expect(gbpReviews.createPostDraft).toHaveBeenCalledWith(T, B, 'Generated reply text', 'TIP');
    expect(gbpReviews.approvePost).toHaveBeenCalledWith('post1', T, 'agent_post');
    expect(gbpReviews.publishPost).toHaveBeenCalledWith(T, B, 'post1');
    expect(plans.completeItem).toHaveBeenCalledWith(T, 'item_c', 'DONE');
  });

  it('content: LLM unavailable → honest CONTENT_UNAVAILABLE, no invented post', async () => {
    const planToday = [{ id: 'item_c', lever: 'CONTENT', status: 'PLANNED', title: 'tip' }];
    const { svc, gbpReviews } = makeDeps({ plan: { today: planToday }, llm: { ok: false, error: 'LLM provider not configured' } });
    const r = await svc.runLoop(T, B);
    expect(gbpReviews.createPostDraft).not.toHaveBeenCalled();
    expect(r.actions.find((a) => a.status === 'CONTENT_UNAVAILABLE')?.ref).toBe('item_c');
    expect(r.published).toBe(0);
  });

  it('content idempotency: a post already exists today → no second auto post', async () => {
    const planToday = [{ id: 'item_c', lever: 'CONTENT', status: 'PLANNED', title: 'tip' }];
    const { svc, gbpReviews } = makeDeps({ plan: { today: planToday }, postCount: 1 });
    const r = await svc.runLoop(T, B);
    expect(gbpReviews.createPostDraft).not.toHaveBeenCalled();
    expect(r.published).toBe(0);
  });

  it('profile: due GBP_COMPLETENESS + audit gap + customer values → patch applied + item settled', async () => {
    const planToday = [{ id: 'item_p', lever: 'GBP_COMPLETENESS', status: 'PLANNED', title: 'Close profile gaps' }];
    const audit = { id: 'aud1', status: 'COMPLETED', completionScore: 60, missingFields: ['website', 'primaryPhone'] };
    const { svc, gbpReviews, plans } = makeDeps({ plan: { today: planToday }, audit });
    const r = await svc.runLoop(T, B);
    expect(gbpReviews.patchProfileFields).toHaveBeenCalledWith(
      T,
      B,
      { website: 'https://testco.example', primaryPhone: '+91-11-12345678', description: undefined },
    );
    expect(plans.completeItem).toHaveBeenCalledWith(T, 'item_p', 'DONE');
    expect(r.profilePatch?.status).toBe('APPLIED');
    expect(r.published).toBe(1);
  });

  it('profile: no audit observation → AUDIT_UNAVAILABLE, nothing written', async () => {
    const planToday = [{ id: 'item_p', lever: 'GBP_COMPLETENESS', status: 'PLANNED', title: 'Close profile gaps' }];
    const { svc, gbpReviews } = makeDeps({ plan: { today: planToday }, audit: null });
    const r = await svc.runLoop(T, B);
    expect(gbpReviews.patchProfileFields).not.toHaveBeenCalled();
    expect(r.profilePatch?.status).toBe('AUDIT_UNAVAILABLE');
  });

  it('profile: audit shows complete → ALREADY_COMPLETE, item settled, no write', async () => {
    const planToday = [{ id: 'item_p', lever: 'GBP_COMPLETENESS', status: 'PLANNED', title: 'Close profile gaps' }];
    const audit = { id: 'aud1', status: 'COMPLETED', completionScore: 100, missingFields: [] };
    const { svc, gbpReviews, plans } = makeDeps({ plan: { today: planToday }, audit });
    const r = await svc.runLoop(T, B);
    expect(gbpReviews.patchProfileFields).not.toHaveBeenCalled();
    expect(plans.completeItem).toHaveBeenCalledWith(T, 'item_p', 'DONE');
    expect(r.profilePatch?.status).toBe('ALREADY_COMPLETE');
  });

  it('profile: gap has no customer value → NO_VALUES_FOR_GAPS, no invented write', async () => {
    const planToday = [{ id: 'item_p', lever: 'GBP_COMPLETENESS', status: 'PLANNED', title: 'Close profile gaps' }];
    // Business record has no website/phone/description on file.
    const bizNoVals = { id: B, tenantId: T, name: 'Test Co', category: 'Pet Grooming', city: 'Gurgaon', industry: 'PET_SERVICES' };
    const audit = { id: 'aud1', status: 'COMPLETED', completionScore: 40, missingFields: ['website'] };
    const { svc, gbpReviews } = makeDeps({ plan: { today: planToday }, audit, business: bizNoVals });
    const r = await svc.runLoop(T, B);
    expect(gbpReviews.patchProfileFields).not.toHaveBeenCalled();
    expect(r.profilePatch?.status).toBe('NO_VALUES_FOR_GAPS');
  });

  it('citations: due CITATIONS item + GATED audit (no observations) → item NOT settled, no fix queued', async () => {
    const planToday = [{ id: 'item_cit', lever: 'CITATIONS', status: 'PLANNED', title: 'Reconcile NAP' }];
    const { svc, plans, approvals, calls } = makeDeps({
      plan: { today: planToday },
      citationAudit: { businessId: B, businessType: 'HYPER_LOCAL', sourceConfigured: false, targets: 4, observed: 0, listed: 0, mismatch: 0, notListed: 0, consistencyScore: null, gated: true, rows: [] },
    });
    const r = await svc.runLoop(T, B);
    // GATED with zero observations: the item stays PLANNED, no fabricated fix.
    expect(calls['plan.complete']).not.toHaveBeenCalled();
    expect(approvals.create).not.toHaveBeenCalled();
    expect(r.actions.find((a) => a.kind === 'CITATION_FIX')?.status).toBe('GATED');
    expect(r.citations?.gated).toBe(true);
    expect(r.citations?.consistencyScore).toBeNull();
  });

  it('citations: all-observed-and-consistent → item settled + LEARN memory fact', async () => {
    const planToday = [{ id: 'item_cit', lever: 'CITATIONS', status: 'PLANNED', title: 'Reconcile NAP' }];
    const { svc, plans, calls } = makeDeps({
      plan: { today: planToday },
      citationAudit: { businessId: B, businessType: 'HYPER_LOCAL', sourceConfigured: true, targets: 4, observed: 4, listed: 4, mismatch: 0, notListed: 0, consistencyScore: 100, gated: false, rows: [] },
    });
    const r = await svc.runLoop(T, B);
    expect(plans.completeItem).toHaveBeenCalledWith(T, 'item_cit', 'DONE');
    expect(calls['memory.record']).toHaveBeenCalled();
    expect(r.actions.find((a) => a.kind === 'CITATION_FIX')?.status).toBe('ALL_CONSISTENT');
    expect(r.citations?.consistencyScore).toBe(100);
  });

  it('citations: live mismatch/missing → one Tier-B CITATION_FIX approval, deduped', async () => {
    const findings = [
      { directoryId: 'justdial', directoryName: 'Justdial', tier: 1, status: 'MISMATCH', observed: true, consistent: false, mismatches: ['phone'], expectedNap: { name: 'Test Co' }, observedNap: { phone: '999' }, observedSource: 'owner' },
      { directoryId: 'sulekha', directoryName: 'Sulekha', tier: 1, status: 'NOT_LISTED', observed: true, consistent: false, mismatches: [], expectedNap: { name: 'Test Co' }, observedNap: null, observedSource: 'owner' },
    ];
    const { svc, approvals } = makeDeps({
      plan: { today: [{ id: 'item_cit', lever: 'CITATIONS', status: 'PLANNED', title: 'Reconcile NAP' }] },
      citationAudit: { businessId: B, businessType: 'HYPER_LOCAL', sourceConfigured: true, targets: 4, observed: 4, listed: 2, mismatch: 1, notListed: 1, consistencyScore: 50, gated: false, rows: findings },
      agent: { id: 'agent_rev' },
    });
    const r = await svc.runLoop(T, B);
    expect(approvals.create).toHaveBeenCalledWith(
      T,
      expect.objectContaining({
        agentId: 'agent_rev',
        actionType: 'CITATION_FIX',
        riskLevel: 'MEDIUM',
        actionData: expect.objectContaining({ planItemId: 'item_cit', consistencyScore: 50, observed: 4 }),
      }),
    );
    // Two findings but ONE approval row (deduped per business), not one per directory.
    expect(r.queuedForApproval).toBe(1);
    expect(r.actions.find((a) => a.kind === 'CITATION_FIX')?.status).toBe('PENDING_APPROVAL');
  });

  it('citations: no CITATIONS item due today → audit never runs', async () => {
    const { svc, calls } = makeDeps({ plan: { today: [{ id: 'item_x', lever: 'CONTENT', status: 'PLANNED', title: 'tip' }] } });
    await svc.runLoop(T, B);
    expect(calls['citation.audit']).not.toHaveBeenCalled();
  });

  it('metering: real LLM tokens are recorded with a cost', async () => {
    const { svc, usage } = makeDeps({ openReviews: [POSITIVE] });
    await svc.runLoop(T, B);
    expect(usage.record).toHaveBeenCalledWith('AI_EXECUTION', T, expect.objectContaining({ amount: 30, resourceType: 'gbp-loop' }));
  });

  it('LEARN + REPORT: memory fact + owner notification written', async () => {
    const { svc, calls } = makeDeps({ openReviews: [POSITIVE] });
    const r = await svc.runLoop(T, B);
    expect(r.memoryRecorded).toBe(true);
    expect(r.reported).toBe(true);
    expect(calls['memory.record']).toHaveBeenCalled();
    expect(calls['notification.create']).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ userId: 'owner1', type: 'AUTOPILOT_REPORT', businessId: B }),
      }),
    );
  });

  it('audit: a successful run writes an AUTOPILOT_LOOP event', async () => {
    const { svc, calls } = makeDeps({ openReviews: [POSITIVE] });
    await svc.runLoop(T, B);
    expect(calls['audit.record']).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'AUTOPILOT_LOOP', source: 'gbp-loop', businessId: B }),
    );
  });
});

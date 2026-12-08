import { PostSchedulerService, PostSchedulerResult } from '../src/autopilot/post-scheduler.service';

// Hand-instantiated PostSchedulerService with mocked guardrail services + a
// mock Prisma + mock GBP write service (same shape as the gbp-loop-honesty
// spec). No @nestjs/testing, no live Google. Invariants under test:
//   - any guardrail trip (plan / consent / connection) → ZERO GBP writes
//   - low-risk due SCHEDULED post → Tier A auto-approve + real publishPost
//   - high-risk due post (OFFER/EVENT/PRODUCT) → PENDING approval, NEVER
//     auto-published; deduped on re-run; no agent → honest NO_AGENT
//   - a failed publish marks the post FAILED (never PUBLISHED)
//   - sweepAllTenants fans out per tenant through the same path

const T = 'tenant1';
const B = 'business1';
const AGENT = 'agent_gbp_posts';

function makeDeps(overrides: any = {}) {
  const calls: Record<string, jest.Mock> = {};
  const fn = (name: string, value?: any) => {
    calls[name] =
      typeof value === 'function' ? jest.fn(value) : jest.fn().mockResolvedValue(value);
    return calls[name];
  };

  const prisma: any = {
    client: {
      post: {
        findMany: fn('post.findMany', overrides.duePosts ?? []),
        findFirst: fn('post.findFirst', overrides.post ?? null),
        update: fn('post.update', (o: any) => o),
      },
      agent: { findFirst: fn('agent.findFirst', 'agent' in overrides ? overrides.agent : { id: AGENT }) },
      actionApproval: {
        findMany: fn('approval.findMany', overrides.pendingApprovals ?? []),
        create: fn('approval.create', () => ({ id: 'appr_new', status: 'PENDING' })),
      },
      user: { findFirst: fn('user.findFirst', overrides.owner ?? { id: 'owner1' }) },
      notification: { create: fn('notification.create') },
      event: { create: fn('event.create') },
    },
  };

  const autopilot = {
    isPlanActive: fn('planActive', overrides.planActive ?? true),
    hasGbpConnected: fn('gbpConnected', overrides.connected ?? true),
  };
  const consent = { current: fn('consent.current', overrides.consent ?? { automatedActionsConsent: true }) };
  const approvals = {
    create: fn('appr.create', () => ({ id: 'appr_new', status: 'PENDING' })),
  };
  const gbpReviews: any = {
    approvePost: fn('approvePost', () => ({ approved: true })),
    publishPost: fn('pubPost', overrides.pubPost ?? { published: true, approved: true, status: 'PUBLISHED', note: 'Post published' }),
  };
  const audit = { record: fn('audit.record') };

  const svc = new PostSchedulerService(
    prisma,
    autopilot as any,
    consent as any,
    approvals as any,
    gbpReviews,
    audit as any,
  );
  return { svc, calls, prisma, gbpReviews, approvals, autopilot, audit };
}

const dueLowRisk = {
  id: 'post1',
  tenantId: T,
  businessId: B,
  platform: 'GBP',
  topic: null,
  contentType: 'UPDATE',
  status: 'SCHEDULED',
  scheduledAt: new Date(Date.now() - 60_000),
};
const dueHighRisk = { ...dueLowRisk, id: 'post2', topic: 'OFFER' };

describe('PostSchedulerService (POST_SCHEDULER, §10)', () => {
  it('guardrail: plan not active → zero GBP calls, honest status', async () => {
    const { svc, gbpReviews, approvals } = makeDeps({ planActive: false, duePosts: [dueLowRisk] });
    const r: PostSchedulerResult = await svc.publishDue(T, B);
    expect(r.status).toBe('PLAN_NOT_ACTIVE');
    expect(gbpReviews.publishPost).not.toHaveBeenCalled();
    expect(gbpReviews.approvePost).not.toHaveBeenCalled();
    expect(approvals.create).not.toHaveBeenCalled();
  });

  it('guardrail: no B10 consent → zero GBP calls, honest status', async () => {
    const { svc, gbpReviews } = makeDeps({ consent: { automatedActionsConsent: false }, duePosts: [dueLowRisk] });
    const r = await svc.publishDue(T, B);
    expect(r.status).toBe('CONSENT_REQUIRED');
    expect(gbpReviews.publishPost).not.toHaveBeenCalled();
  });

  it('guardrail: disconnected GBP → zero writes, DISCONNECTED status', async () => {
    const { svc, gbpReviews } = makeDeps({ connected: false, duePosts: [dueLowRisk] });
    const r = await svc.publishDue(T, B);
    expect(r.status).toBe('DISCONNECTED');
    expect(gbpReviews.publishPost).not.toHaveBeenCalled();
    expect(r.published).toBe(0);
  });

  it('no due posts → NO_DUE_POSTS, zero writes', async () => {
    const { svc, gbpReviews } = makeDeps({});
    const r = await svc.publishDue(T, B);
    expect(r.status).toBe('NO_DUE_POSTS');
    expect(gbpReviews.publishPost).not.toHaveBeenCalled();
  });

  it('Tier A: due low-risk post auto-approves + publishes via the real v4 publisher', async () => {
    const { svc, gbpReviews, audit } = makeDeps({ duePosts: [dueLowRisk] });
    const r = await svc.publishDue(T, B);
    expect(r.status).toBe('OK');
    expect(r.published).toBe(1);
    expect(gbpReviews.approvePost).toHaveBeenCalledWith('post1', T, 'POST_SCHEDULER');
    expect(gbpReviews.publishPost).toHaveBeenCalledWith(T, B, 'post1');
    expect(audit.record).toHaveBeenCalledTimes(1);
  });

  it('Tier B: a due OFFER post is queued for owner approval, NEVER auto-published', async () => {
    const { svc, gbpReviews, approvals } = makeDeps({ duePosts: [dueHighRisk] });
    const r = await svc.publishDue(T, B);
    expect(gbpReviews.publishPost).not.toHaveBeenCalled();
    expect(r.queuedForApproval).toBe(1);
    expect(approvals.create).toHaveBeenCalledTimes(1);
    const arg = approvals.create.mock.calls[0];
    expect(arg[1].actionType).toBe('POST_PUBLISH');
    expect(arg[1].actionData.postId).toBe('post2');
    expect(arg[1].riskLevel).toBe('HIGH');
  });

  it('Tier B dedupe: an existing PENDING approval for the same post is not duplicated', async () => {
    const { svc, approvals } = makeDeps({
      duePosts: [dueHighRisk],
      pendingApprovals: [{ actionData: { postId: 'post2' } }],
    });
    const r = await svc.publishDue(T, B);
    expect(approvals.create).not.toHaveBeenCalled();
    expect(r.queuedForApproval).toBe(0);
    expect(r.actions.map((a) => a.status)).toContain('ALREADY_QUEUED');
  });

  it('Tier B, no provisioned GBP_POSTS agent → honest NO_AGENT, no approval invented', async () => {
    const { svc, approvals } = makeDeps({ duePosts: [dueHighRisk], agent: null });
    const r = await svc.publishDue(T, B);
    expect(approvals.create).not.toHaveBeenCalled();
    expect(r.actions.map((a) => a.status)).toContain('NO_AGENT');
  });

  it('a failed publish marks the post FAILED + honest PARTIAL, never PUBLISHED', async () => {
    const { svc, gbpReviews, prisma } = makeDeps({
      duePosts: [dueLowRisk],
      pubPost: {
        published: false,
        approved: true,
        status: 'TOKEN_UNAVAILABLE',
        note: 'The Google token could not be refreshed.',
      },
    });
    const r = await svc.publishDue(T, B);
    expect(r.status).toBe('PARTIAL');
    expect(r.published).toBe(0);
    expect(r.failed).toBe(1);
    expect(gbpReviews.publishPost).toHaveBeenCalled();
    expect(prisma.client.post.update).toHaveBeenCalledWith({
      where: { id: 'post1' },
      data: { status: 'FAILED', error: expect.stringContaining('TOKEN_UNAVAILABLE') },
    });
  });

  it('sweepAllTenants fans out through the guardrailed path (zero-write when nothing due)', async () => {
    const { svc } = makeDeps({});
    const out = await svc.sweepAllTenants();
    expect(out).toEqual({ tenants: 0, published: 0, failed: 0, queued: 0 });
  });

  it('publishOne: a non-GBP post is refused honestly (nothing sent to Google)', async () => {
    const { svc, gbpReviews } = makeDeps({
      post: { id: 'p', tenantId: T, platform: 'FACEBOOK', status: 'DRAFT', businessId: B },
    });
    const out = await svc.publishOne(T, 'p');
    expect(out.published).toBe(false);
    expect(out.status).toBe('NOT_GBP');
    expect(gbpReviews.publishPost).not.toHaveBeenCalled();
  });

  it('publishOne: a GBP post goes through the real publisher, and a failure marks FAILED', async () => {
    const { svc, gbpReviews, prisma } = makeDeps({
      post: { id: 'p', tenantId: T, platform: 'GBP', status: 'DRAFT', businessId: B },
      pubPost: { published: false, approved: true, status: 'API_ERROR', note: 'HTTP 500' },
    });
    const out = await svc.publishOne(T, 'p');
    expect(gbpReviews.publishPost).toHaveBeenCalledWith(T, B, 'p');
    expect(out.published).toBe(false);
    expect(out.status).toBe('API_ERROR');
    expect(prisma.client.post.update).toHaveBeenCalledWith({
      where: { id: 'p' },
      data: { status: 'FAILED', error: expect.stringContaining('API_ERROR') },
    });
  });
});

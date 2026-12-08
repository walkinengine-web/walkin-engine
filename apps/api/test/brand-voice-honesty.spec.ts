import { BrandVoiceService } from '../src/content/brand-voice.service';
import { GbpLoopService } from '../src/autopilot/gbp-loop.service';

// Quality 3 — brand-voice model + content scorer honesty (mocked, no live LLM).
// The invariants under test:
//   - resolveVoice is a fixed curated matrix (+ owner override) — no inference
//   - scoreContent measures the ACTUAL text (length / hook / local / cta /
//     offer) and never invents a number the text doesn't support
//   - an invented offer ALWAYS fails the gate, regardless of the numeric score
//   - the loop publishes only when the draft clears the gate; a failing
//     draft is created as a DRAFT but NOT auto-published and the plan item
//     is NOT settled

const svc = new BrandVoiceService();

describe('BrandVoiceService.resolveVoice (Quality 3) — deterministic, no inference', () => {
  it('HYPER_LOCAL → warm_friendly (expects local signal + CTA)', () => {
    const v = svc.resolveVoice({ businessType: 'HYPER_LOCAL' });
    expect(v.tone).toBe('warm_friendly');
    expect(v.expectsLocalSignal).toBe(true);
    expect(v.expectsCta).toBe(true);
  });

  it('STATE_WIDE defaults to expert_authority, but REVIEW_VELOCITY goal → community_local', () => {
    expect(svc.resolveVoice({ businessType: 'STATE_WIDE' }).tone).toBe('expert_authority');
    expect(svc.resolveVoice({ businessType: 'STATE_WIDE', primaryGoal: 'REVIEW_VELOCITY' }).tone).toBe('community_local');
  });

  it('NATIONAL → expert_authority; ONLINE_ONLY+BRAND → playful_memorable, else concise_professional', () => {
    expect(svc.resolveVoice({ businessType: 'NATIONAL' }).tone).toBe('expert_authority');
    expect(svc.resolveVoice({ businessType: 'ONLINE_ONLY', primaryGoal: 'BRAND' }).tone).toBe('playful_memorable');
    expect(svc.resolveVoice({ businessType: 'ONLINE_ONLY', primaryGoal: 'MORE_VISITS' }).tone).toBe('concise_professional');
  });

  it('unknown / unclassified → neutral_default (never a fabricated voice)', () => {
    expect(svc.resolveVoice({}).tone).toBe('neutral_default');
    expect(svc.resolveVoice({ businessType: 'SOMETHING_ELSE' }).tone).toBe('neutral_default');
    expect(svc.resolveVoice({ businessType: null }).tone).toBe('neutral_default');
  });

  it('owner-supplied brandVoice.tone override wins', () => {
    const v = svc.resolveVoice({ businessType: 'HYPER_LOCAL', brandVoice: { tone: 'expert_authority', label: 'Owner voice' } });
    expect(v.tone).toBe('expert_authority');
    expect(v.label).toBe('Owner voice');
  });

  it('an owner override to an unknown tone falls back to the derived matrix (never crashes)', () => {
    const v = svc.resolveVoice({ businessType: 'HYPER_LOCAL', brandVoice: { tone: 'nonsense' } });
    expect(v.tone).toBe('warm_friendly');
  });
});

describe('BrandVoiceService.scoreContent (Quality 3) — real measurements only', () => {
  const warm = svc.resolveVoice({ businessType: 'HYPER_LOCAL' });

  it('a clean, local, CTA-bearing draft scores high and passes', () => {
    const s = svc.scoreContent('Did you know? Our Gurgaon grooming clinic now books weekend slots. Stop by — we would love to meet your pup.', warm, { city: 'Gurgaon' });
    expect(s.passed).toBe(true);
    expect(s.score).toBeGreaterThanOrEqual(80);
    expect(s.checks.find((c) => c.name.startsWith('Local signal'))!.pass).toBe(true);
    expect(s.checks.find((c) => c.name.startsWith('Closing call-to-action'))!.pass).toBe(true);
  });

  it('an invented offer ALWAYS fails the gate even if the numeric score is high', () => {
    const s = svc.scoreContent('50% off grooming this weekend, a limited deal for everyone. Come get it.', warm, { city: 'Gurgaon' });
    expect(s.passed).toBe(false);
    expect(s.checks.find((c) => c.name.startsWith('No invented offers'))!.pass).toBe(false);
  });

  it('a too-short, flat draft fails on length + hook (score below threshold)', () => {
    const s = svc.scoreContent('Nice.', warm, { city: 'Gurgaon' });
    expect(s.passed).toBe(false);
    expect(s.score).toBeLessThan(40);
    expect(s.checks.find((c) => c.name.startsWith('Length'))!.pass).toBe(false);
    expect(s.checks.find((c) => c.name.startsWith('Hook'))!.pass).toBe(false);
  });

  it('a voice that needs local signal fails when the draft has none', () => {
    // "We refined the scheduling calendar, so appointments are easier to arrange now."
    // carries no local cue (in/near/local/our/community/your) and no CTA cue,
    // so the local-signal check genuinely fails for a local voice.
    const s = svc.scoreContent('We refined the scheduling calendar, so appointments are easier to arrange now.', warm, { city: 'Gurgaon' });
    // No city / no local cue / no CTA → local + cta fail
    expect(s.passed).toBe(false);
    expect(s.checks.find((c) => c.name.startsWith('Local signal'))!.pass).toBe(false);
  });

  it('a non-local voice (expert) does NOT require local signal — same text passes there', () => {
    const expert = svc.resolveVoice({ businessType: 'NATIONAL' });
    const s = svc.scoreContent('Here is a concrete tip: pre-soak dog coats in lukewarm water before drying. It cuts the dry time in half.', expert, {});
    expect(s.checks.find((c) => c.name.startsWith('Local signal'))!.pass).toBe(true); // awarded, not required
  });

  it('empty draft scores 0 and fails (nothing invented)', () => {
    const s = svc.scoreContent('', warm, { city: 'Gurgaon' });
    expect(s.score).toBe(0);
    expect(s.passed).toBe(false);
  });
});

// ── loop integration: the gate actually gates ──────────────────────────

describe('GbpLoopService content step — the voice quality gate (Quality 3)', () => {
  function makeLoop(overrides: any = {}) {
    const calls: Record<string, jest.Mock> = {};
    const fn = (name: string, value?: any) => {
      calls[name] = typeof value === 'function' ? jest.fn(value) : jest.fn().mockResolvedValue(value);
      return calls[name];
    };
    const prisma: any = {
      client: {
        business: { findFirst: fn('business.findFirst', overrides.business ?? { id: 'b1', tenantId: 't1', name: 'Test Co', category: 'Pet Grooming', city: 'Gurgaon', strategy: null }) },
        agent: { findFirst: fn('agent.findFirst', overrides.agent ?? null) },
        review: { findMany: fn('review.findMany', []) },
        post: { count: fn('post.count', 0), findUnique: fn('post.findUnique', null) },
        actionApproval: { findMany: fn('approval.findMany', []), create: fn('approval.create', () => ({ id: 'a' })) },
        user: { findFirst: fn('user.findFirst', { id: 'owner1' }) },
        notification: { create: fn('notification.create') },
        event: { create: fn('event.create') },
        businessMemory: { upsert: fn('memory.upsert') },
        profileAudit: { findFirst: fn('profileAudit.findFirst', null) },
      },
    };
    const consent = { current: fn('consent.current', { automatedActionsConsent: true }) };
    const autopilot = { isPlanActive: fn('planActive', true), hasGbpConnected: fn('connected', true) };
    const gbpReviews: any = {
      requestReviewReply: fn('reqReply'),
      approveReviewReply: fn('approveReply', () => ({ approved: true })),
      publishReviewReply: fn('pubReply', { published: true, status: 'PUBLISHED' }),
      createPostDraft: fn('postDraft', () => ({ postId: 'post1', status: 'DRAFT' })),
      approvePost: fn('approvePost', () => ({ approved: true })),
      publishPost: fn('pubPost', overrides.pubPost ?? { published: true, status: 'PUBLISHED', note: 'ok' }),
      patchProfileFields: fn('patchProfile', { applied: true, status: 'APPLIED', fields: [], note: '' }),
    };
    const plans = { getPlan: fn('plan.get', overrides.plan ?? null), completeItem: fn('plan.complete') };
    const approvals = { create: fn('appr.create'), consume: fn('appr.consume'), verify: fn('appr.verify') };
    const llm = { generateText: fn('llm', overrides.llm ?? { ok: true, text: 'Generated reply text', model: 'gpt-4o', inputTokens: 10, outputTokens: 20 }) };
    const usage = { record: fn('usage.record', () => ({ id: 'u' })) };
    const memory = { record: fn('memory.record') };
    const audit = { record: fn('audit.record') };
    const citations = { audit: fn('citation.audit', { businessId: 'b1', businessType: 'HYPER_LOCAL', sourceConfigured: false, targets: 4, observed: 0, listed: 0, mismatch: 0, notListed: 0, consistencyScore: null, gated: true, rows: [] }) };
    const brandVoice = new BrandVoiceService();
    const service = new GbpLoopService(prisma, consent as any, autopilot as any, gbpReviews, plans as any, approvals as any, llm as any, usage as any, memory as any, audit as any, citations as any, brandVoice);
    return { service, calls, gbpReviews, plans, prisma };
  }

  const CONTENT_PLAN = { today: [{ id: 'item_c', lever: 'CONTENT', status: 'PLANNED', title: 'Publish a tip post' }] };

  it('a draft that includes an invented offer is held as a DRAFT — not auto-published, item not settled', async () => {
    const { service, calls, gbpReviews, plans } = makeLoop({
      plan: CONTENT_PLAN,
      agent: { id: 'agent_post', code: 'GBP_POSTS' },
      llm: { ok: true, text: 'We have a discount deal for you this week, come visit soon!', model: 'gpt-4o' },
    });
    const r = await service.runLoop('t1', 'b1');
    // Draft still created…
    expect(calls['postDraft']).toHaveBeenCalled();
    // …but the gate blocked auto-publish + settlement.
    expect(gbpReviews.approvePost).not.toHaveBeenCalled();
    expect(gbpReviews.publishPost).not.toHaveBeenCalled();
    expect(plans.completeItem).not.toHaveBeenCalled();
    expect(r.actions.find((a) => a.status === 'QUALITY_GATE')?.ref).toBe('post1');
    expect(r.published).toBe(0);
  });

  it('a clean draft clears the gate → auto-published + item settled (default neutral voice)', async () => {
    const { service, calls, gbpReviews, plans } = makeLoop({
      plan: CONTENT_PLAN,
      agent: { id: 'agent_post', code: 'GBP_POSTS' },
      llm: { ok: true, text: 'We are now open till 10pm this week, and we will have extra groomers on the floor.', model: 'gpt-4o' },
    });
    const r = await service.runLoop('t1', 'b1');
    expect(calls['postDraft']).toHaveBeenCalled();
    expect(gbpReviews.approvePost).toHaveBeenCalled();
    expect(gbpReviews.publishPost).toHaveBeenCalled();
    expect(plans.completeItem).toHaveBeenCalledWith('t1', 'item_c', 'DONE');
    expect(r.published).toBe(1);
    expect(r.actions.find((a) => a.status === 'QUALITY_GATE')).toBeUndefined();
  });
});

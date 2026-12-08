/**
 * GBP live-write verification harness (OLYMPIAN_GBP_PLAN §10 open item #6 /
 * Definition of Done line 2: "a connected GBP moves on its own — review
 * replied, post published, all READ-VERIFIED against Google").
 *
 * What it does
 *   - Drives the REAL GbpReviewsPostsService (not raw fetch) so every gate
 *     stays intact: scope check, token refresh (P0.3 encrypted at rest),
 *     two-step draft→approve→publish, and the v4 write hosts.
 *   - READ-ONLY BY DEFAULT. It syncs + lists live reviews/posts and prints a
 *     PREVIEW of exactly what a write would send. Nothing is written to
 *     Google unless run with WRITE=1 AND CONFIRM=<tenantId>.
 *
 * Run (from the repo root):
 *   npx tsx tools/gbp_write_test.ts                    # DRY RUN (reads only)
 *   npx tsx tools/gbp_write_test.ts TENANT=<id>        # dry run, explicit target
 *   npx tsx tools/gbp_write_test.ts WRITE=1 CONFIRM=<tenantId>   # real writes
 *
 * Safety invariants (this is a public write on a real customer's GBP):
 *   - never touches a disposable walkin.test tenant (refuses to target one);
 *   - CONFIRM must exactly equal the target tenant id, else aborts;
 *   - write content is fixed, minimal and clearly marked as a verification
 *     post/reply — no LLM, no invented specifics;
 *   - after publishing, both writes are READ BACK from Google (listReviews →
 *     response field, listPosts → post id) and reported VERIFIED/NOT;
 *   - every GATED/failed path is reported honestly, never counted as success.
 */
import * as dotenv from 'dotenv';
import * as path from 'path';
// This tool is run from the repo root (or tools/) — load the root .env.
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '..', '.env') });

import { PrismaClient } from '@prisma/client';
import {
  GbpReviewsPostsService,
  GBP_V4_BASE,
} from '../apps/api/src/integrations/gbp-reviews-posts.service';
import { CredentialCipher } from '../apps/api/src/common/crypto/credential-cipher.service';

/** Fixed, minimal, clearly-marked verification content (never LLM-generated). */
const TEST_REPLY =
  'Thank you for taking the time to leave a review! A short, friendly note from our team to confirm we have heard you. (WalkIn Engine live-write verification reply)';
const TEST_POST =
  'We are here for you. Thank you for stopping by. (WalkIn Engine live-write verification post)';

function fakeConfig(): any {
  const get = (k: string, d?: unknown) => (k in process.env && process.env[k] ? process.env[k] : d);
  return { get } as any;
}

function envFlag(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() ? v.trim() : undefined;
}

// Synthetic (non-real-customer) email domains this project's test harnesses use.
// A tenant whose users are ALL on these domains is disposable — never a target
// for a public write. Real owners (e.g. the Dream Tails GBP) use real domains.
const SYNTHETIC_DOMAINS = /@(walkin\.test|example\.com|test\.io)$/i;

/** True when the tenant has at least one user and every user email is synthetic. */
function isDisposableTenant(emails: string[]): boolean {
  const nonEmpty = emails.filter(Boolean);
  return nonEmpty.length > 0 && nonEmpty.every((e) => SYNTHETIC_DOMAINS.test(e));
}

function step(title: string): void {
  console.log(`\n=== ${title} ===`);
}

async function main(): Promise<void> {
  const WRITE = envFlag('WRITE') === '1';
  const CONFIRM = envFlag('CONFIRM');

  const prisma = new PrismaClient();
  const cipher = new CredentialCipher();
  // The service expects a PrismaService (exposes `.client`), not a raw client.
  const svc = new GbpReviewsPostsService({ client: prisma } as any, fakeConfig(), cipher);

  // ── Target the real connected GBP (never a disposable test tenant) ─────
  step('TARGET');
  let targetTenant = envFlag('TENANT');
  let targetBusiness = envFlag('BUSINESS');
  let integration: any = null;
  if (targetTenant) {
    integration = await prisma.integration.findFirst({
      where: {
        tenantId: targetTenant,
        provider: 'GOOGLE_BUSINESS_PROFILE',
        status: 'CONNECTED',
        ...(targetBusiness ? { businessId: targetBusiness } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
  } else {
    const all = await prisma.integration.findMany({
      where: { provider: 'GOOGLE_BUSINESS_PROFILE', status: 'CONNECTED' },
      select: { id: true, tenantId: true, businessId: true },
      orderBy: { createdAt: 'desc' },
    });
    const distinctTenants = [...new Set(all.map((i) => i.tenantId))];
    if (distinctTenants.length === 0) {
      console.log('No CONNECTED Google Business Profile integrations found. Nothing to verify.');
      await prisma.$disconnect();
      return;
    }
    // Skip disposable (synthetic) tenants so auto-discovery targets a real owner.
    const emailByTenant = new Map<string, string[]>();
    for (const t of distinctTenants) {
      const users = await prisma.user.findMany({ where: { tenantId: t }, select: { email: true } });
      emailByTenant.set(t, users.map((u) => u.email || ''));
    }
    const realTenants = distinctTenants.filter((t) => !isDisposableTenant(emailByTenant.get(t) ?? []));
    if (realTenants.length === 0) {
      console.log(
        `${distinctTenants.length} connected GBP tenants found, but ALL are disposable test tenants — nothing real to verify. Re-run with TENANT=<real owner id>.`,
      );
      await prisma.$disconnect();
      return;
    }
    if (realTenants.length > 1) {
      console.log(
        `Multiple real connected GBP tenants (${realTenants.join(', ')}). Re-run with TENANT=<id> ${targetBusiness ? '' : 'and BUSINESS=<id> '}(to pick one).`,
      );
      await prisma.$disconnect();
      process.exit(1);
    }
    targetTenant = realTenants[0];
    integration = all.find((i) => i.tenantId === targetTenant)!;
    targetBusiness = integration.businessId ?? undefined;
  }
  if (!integration) {
    console.log('No connected GBP integration for that target. Nothing to verify.');
    await prisma.$disconnect();
    return;
  }

  // Refuse to drive a public write against a disposable test tenant.
  const users = await prisma.user.findMany({ where: { tenantId: targetTenant }, select: { email: true } });
  const emails = users.map((u) => u.email || '').filter(Boolean);
  if (isDisposableTenant(emails)) {
    console.log(`REFUSED: tenant ${targetTenant} is a disposable test tenant (${emails[0]}). Public writes target real tenants only.`);
    await prisma.$disconnect();
    process.exit(1);
  }
  console.log(`target tenant=${targetTenant} business=${targetBusiness || '(unbound)'} integration=${integration.id} (write=${WRITE ? 'ON' : 'OFF'})`);

  // ── READ PHASE (always, Google reads only — no local DB writes in dry run) ──
  step('READ: live reviews');
  const reviews = await svc.listReviews(targetTenant, targetBusiness || '', { pageSize: 100 });
  console.log(`status=${reviews.status} total=${reviews.total} avg=${reviews.averageRating} (${reviews.note})`);
  const openReviews = reviews.reviews.filter((r) => !r.response);
  const targetReview = openReviews[0] ?? null;
  console.log(`open (unanswered) reviews=${openReviews.length} target=${targetReview ? targetReview.externalId : 'NONE'}`);

  step('READ: live posts');
  const posts = await svc.listPosts(targetTenant, targetBusiness || '', { pageSize: 50 });
  console.log(`status=${posts.status} total=${posts.total} (${posts.note})`);

  // ── DRY RUN stops here: preview only, zero writes ──────────────────────
  if (!WRITE) {
    step('PREVIEW (dry run — nothing written to Google)');
    console.log(`would reply to review ${targetReview ? targetReview.externalId : '(no open review — reply step would be skipped)'} with: "${TEST_REPLY}"`);
    console.log(`would publish a post: "${TEST_POST}"`);
    console.log(`would target: ${GBP_V4_BASE}/accounts/.../locations/... (v4 review reply + localPosts)`);
    console.log('\nVERDICT DRY_RUN — reads verified, no writes. To run the real writes: WRITE=1 CONFIRM=' + targetTenant);
    await prisma.$disconnect();
    return;
  }

  // ── WRITE PHASE — owner-gated ───────────────────────────────────────────
  if (CONFIRM !== targetTenant) {
    console.log(`REFUSED: WRITE=1 requires CONFIRM=<target tenant id> exactly (got ${CONFIRM ?? 'none'}, expected ${targetTenant}). No writes made.`);
    await prisma.$disconnect();
    process.exit(1);
  }

  // Sync so local Review rows (keyed by Google externalId) exist for the
  // reply pipeline; this is the only local write in the whole harness, and it
  // happens only on the owner-gated write path.
  await svc.syncReviews(targetTenant, targetBusiness || '');

  const results: Record<string, string> = {};

  step('WRITE: review reply (draft → approve → publish)');
  if (targetReview) {
    await svc.requestReviewReply(targetTenant, targetBusiness || '', targetReview.externalId, TEST_REPLY);
    await svc.approveReviewReply(targetReview.externalId, targetTenant, targetBusiness || '', 'owner-write-test');
    const replyRes = await svc.publishReviewReply(targetTenant, targetBusiness || '', targetReview.externalId);
    results.reply = replyRes.status;
    console.log(`reply publish status=${replyRes.status} (${replyRes.note})`);
  } else {
    results.reply = 'SKIPPED_NO_OPEN_REVIEW';
    console.log('no open review to reply to — reply step skipped (honest, not a failure).');
  }

  step('WRITE: post (draft → approve → publish)');
  const draft = await svc.createPostDraft(targetTenant, targetBusiness || '', TEST_POST, 'UPDATE');
  await svc.approvePost(draft.postId, targetTenant, 'owner-write-test');
  const postRes = await svc.publishPost(targetTenant, targetBusiness || '', draft.postId);
  results.post = postRes.status;
  console.log(`post publish status=${postRes.status} (${postRes.note})`);

  // ── READ-BACK: confirm on Google what actually happened ─────────────────
  step('READ-BACK: verify on Google');
  const verified: Record<string, boolean> = {};
  if (targetReview && results.reply === 'PUBLISHED') {
    const after = await svc.listReviews(targetTenant, targetBusiness || '', { pageSize: 100 });
    const re = after.reviews.find((r) => r.externalId === targetReview.externalId);
    verified.reply = Boolean(re?.response);
    console.log(`reply read-back: ${verified.reply ? 'VERIFIED (Google now shows a response)' : 'NOT VERIFIED (no response visible yet — Google can lag a few minutes)'}`);
  } else {
    verified.reply = false;
  }
  if (postRes.status === 'PUBLISHED' && postRes.externalId) {
    const after = await svc.listPosts(targetTenant, targetBusiness || '', { pageSize: 50 });
    verified.post = after.posts.some((p) => p.externalId === postRes.externalId);
    console.log(`post read-back: ${verified.post ? 'VERIFIED (post id present in Google post list)' : 'NOT VERIFIED (post id not yet in Google post list — Google can lag a few minutes)'}`);
  } else {
    verified.post = false;
  }

  const writesOk = results.reply === 'PUBLISHED' || results.reply === 'SKIPPED_NO_OPEN_REVIEW';
  const verdict = writesOk && results.post === 'PUBLISHED' ? 'PUBLISHED' : 'GATED';
  console.log('\n===== GBP WRITE-TEST VERDICT =====');
  console.log(JSON.stringify({ verdict, writes: results, readBack: verified, tenant: targetTenant }, null, 2));
  await prisma.$disconnect();
  process.exit(0);
}

main().catch(async (e: any) => {
  console.error('FATAL', e?.message ?? e);
  try {
    await new PrismaClient().$disconnect();
  } catch {}
  process.exit(1);
});

// Calls the app's real GbpReviewsPostsService.listReviews (read-only) for the one real GBP tenant.
import * as fs from 'fs';
const env: Record<string, string> = {};
for (const l of fs.readFileSync('E:/N GBP/.env', 'utf8').split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m) env[m[1]] = m[2].replace(/^"|"$/g, '').trim(); }
process.env.DATABASE_URL = env.DATABASE_URL;
// eslint-disable-next-line
const { PrismaClient } = require('E:/N GBP/node_modules/@prisma/client');
import { GbpReviewsPostsService } from 'E:/N GBP/apps/api/src/integrations/gbp-reviews-posts.service';
(async () => {
  const client = new PrismaClient();
  const T = 'cmwji40qb000pt03um4yfrvr1';
  const integ = await client.integration.findFirst({ where: { tenantId: T, provider: 'GOOGLE_BUSINESS_PROFILE' }, select: { businessId: true } });
  const biz = integ?.businessId || (await client.business.findFirst({ where: { tenantId: T }, select: { id: true } }))?.id;
  const svc = new GbpReviewsPostsService({ client } as any, { get: (k: string, d?: any) => env[k] ?? d } as any);
  const r = await svc.listReviews(T, biz, { pageSize: 5 });
  console.log(JSON.stringify({ connected: r.connected, status: r.status, total: r.total, averageRating: r.averageRating, sample: r.reviews.slice(0, 2).map((x) => ({ rating: x.rating, hasAuthor: !!x.authorName, hasText: !!x.text, publishedAt: x.publishedAt, hasReply: !!x.response })), note: r.note }, null, 1));
  await client.$disconnect();
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });

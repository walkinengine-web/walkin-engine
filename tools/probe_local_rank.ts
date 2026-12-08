/*
 * Real end-to-end probe of the browser-based local rank path:
 * LocalRankService.checkLocalRank (the exact class the GBP cycle uses),
 * driven by a real business row, persisting a real RankingSnapshot.
 */
import * as fs from 'fs';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../apps/api/src/database/prisma.service';
import { GoogleMapsBrowserProvider } from '../apps/api/src/seo/rank/google-maps-browser.provider';
import { BrowserPool } from '../apps/api/src/seo/rank/browser-pool';
import { LocalRankService } from '../apps/api/src/seo/rank/local-rank.service';

// Load the root .env into the process (Prisma + ConfigService both read process.env).
const envFile = 'E:/N GBP/.env';
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    if (line.trim().startsWith('#')) continue;
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    process.env[m[1]] = v;
  }
}

async function main() {
  const prisma = new PrismaService();
  const config = new ConfigService(process.env);
  const pool = new BrowserPool(config);
  const maps = new GoogleMapsBrowserProvider(pool, config);
  const localRank = new LocalRankService(prisma as any, maps, pool);

  console.log('browser configured:', pool.isConfigured(), '| executable:', pool.executablePath);
  console.log('provider status:', JSON.stringify(localRank.getProviderStatus(), null, 2));

  // Real target: the Dream Tails business row (real coords + GBP account name).
  const biz = await prisma.client.business.findFirst({
    where: { id: 'cmwj9r56k0050vxcpr2l8wsne' },
  });

  if (!biz) {
    console.log('NO BUSINESS ROW FOUND — probe cannot proceed');
    process.exit(2);
  }
  console.log(
    'business:', biz.name, '| id:', biz.id, '| tenant:', biz.tenantId,
    '| coords:', biz.locations?.[0]?.latitude, biz.locations?.[0]?.longitude,
    biz.latitude, biz.longitude, '| category:', biz.category, '| website:', biz.website,
  );

  const result = await localRank.checkLocalRank(biz.tenantId, biz.id, {
    term: 'pet shop',
    depth: 20,
    targetNames: [biz.name, ...(biz.gbpAccountName ? [biz.gbpAccountName] : [])],
  });

  console.log('--- RESULT: pet shop (depth 20) ---');
  console.log(
    JSON.stringify(
      { ...result, results: result.results?.map((r: any) => ({ rank: r.rank, name: r.name, rating: r.rating, reviews: r.reviewCount })) },
      null,
      2,
    ),
  );

  const result2 = await localRank.checkLocalRank(biz.tenantId, biz.id, {
    term: 'pet spa',
    depth: 10,
    targetNames: [biz.name, ...(biz.gbpAccountName ? [biz.gbpAccountName] : [])],
  });

  console.log('--- RESULT: pet spa (depth 10) ---');
  console.log(
    JSON.stringify(
      {
        ...result2,
        results: result2.results?.map((r: any) => ({ rank: r.rank, name: r.name, rating: r.rating, reviews: r.reviewCount })),
      },
      null,
      2,
    ),
  );

  const snap = await prisma.client.rankingSnapshot.findFirst({ where: { id: result.snapshotId } });
  const snapMeta = snap?.metadata as any;
  console.log('--- PERSISTED SNAPSHOT ---');
  console.log(
    JSON.stringify(
      {
        id: snap?.id,
        status: snap?.status,
        position: snap?.position,
        provider: snap?.provider,
        checkedAt: snap?.checkedAt,
        metaKeys: snapMeta ? Object.keys(snapMeta) : null,
        matchedName: snapMeta?.matchedName,
        searchQuery: snapMeta?.searchQuery,
        resultCount: snapMeta?.results?.length,
      },
      null,
      2,
    ),
  );

  const kw = await prisma.client.keyword.findFirst({ where: { id: result.keywordId } });
  console.log('--- KEYWORD ROW ---');
  console.log(
    JSON.stringify(
      {
        term: kw?.term,
        isTracked: kw?.isTracked,
        lastSyncStatus: kw?.lastSyncStatus,
        position: kw?.position,
        lastCheckedAt: kw?.lastCheckedAt,
      },
      null,
      2,
    ),
  );

  await (prisma.client as any).$disconnect();
}

main().catch((e) => {
  console.error('PROBE FAILED:', e);
  process.exit(1);
});

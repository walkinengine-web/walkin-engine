// Enqueue one REVIEW_MANAGEMENT task for the single real-GBP tenant exactly as TasksService.createTask does
// (task row + bull 'execute-task' job), then poll the result. Read-only intent; prints no secrets.
const fs = require('fs'); const root = 'E:/N GBP';
const env = {}; for (const l of fs.readFileSync(root + '/.env', 'utf8').split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m) env[m[1]] = m[2].replace(/^"|"$/g, '').trim(); }
process.env.DATABASE_URL = env.DATABASE_URL;
const { PrismaClient } = require(root + '/node_modules/@prisma/client');
const Queue = require(root + '/node_modules/bull');
const p = new PrismaClient();
const T = 'cmwji40qb000pt03um4yfrvr1';
const code = process.argv[2] || 'REVIEW_MANAGEMENT';
const msg = process.argv[3] || 'Use get_reviews to fetch our latest Google reviews. Report the total count, the average rating, and how many of the returned reviews still have no owner reply. Do NOT reply to or publish anything.';
(async () => {
  const integ = await p.integration.findFirst({ where: { tenantId: T, provider: 'GOOGLE_BUSINESS_PROFILE' }, select: { businessId: true } });
  const agent = await p.agent.findFirst({ where: { tenantId: T, code }, select: { id: true, businessId: true } });
  const businessId = integ.businessId || agent.businessId;
  const task = await p.task.create({ data: { tenantId: T, businessId, agentId: agent.id, type: 'validation', title: `validation ${code} (live GBP)`, input: { message: msg }, priority: 'MEDIUM', status: 'QUEUED', maxRetries: 0 } });
  const q = new Queue('tasks', env.REDIS_URL);
  await q.add('execute-task', { taskId: task.id, tenantId: T, agentId: agent.id, businessId }, { attempts: 1, removeOnComplete: 100, removeOnFail: 200 });
  let t;
  for (let i = 0; i < 60; i++) { await new Promise((s) => setTimeout(s, 3000)); t = await p.task.findUnique({ where: { id: task.id }, include: { executions: true } }); if (['COMPLETED', 'FAILED', 'CANCELLED'].includes(t.status)) break; }
  const ex = t.executions[0] || {};
  console.log('status', t.status, 'err', t.error, 'tokens', ex.tokensUsed, ex.provider + '/' + ex.model);
  for (const r of ex.metadata?.toolResults || []) console.log('tool', r.name, r.success, JSON.stringify({ status: r.output?.status, total: r.output?.total, avg: r.output?.averageRating, n: r.output?.reviews?.length, unreplied: (r.output?.reviews || []).filter((x) => !x.response).length, err: r.error }));
  console.log('OUT:', String(t.output).slice(0, 600).replace(/\n/g, ' '));
  await q.close(); await p.$disconnect();
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });

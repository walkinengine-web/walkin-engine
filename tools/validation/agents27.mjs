// Runs every one of the 27 agents once through the real queue → AgentExecutor → LLM → tools path.
// Output: per-agent status, tokens, provider/model row, tools invoked (+ok/err), output excerpt. JSON saved for the report.
import fs from 'node:fs';
const BASE = 'http://localhost:3001';
const OUT = process.argv[2] || 'E:/N GBP/tools/validation/agents27.json';
const only = process.argv[3] ? process.argv[3].split(',') : null;
const j = async (r) => { const t = await r.text(); try { return JSON.parse(t); } catch { return t; } };
const P = {
  WALKIN_AI: 'Delegate a website audit to the right specialist agent, then summarise what you delegated in one sentence.',
  INTELLIGENCE_LEAD: 'Use analyze_keywords for "bakery Austin" and summarise the result in 3 bullets.',
  SEO_LEAD: 'Use track_rankings for the keyword "bakery austin" and report the honest result.',
  REPUTATION_LEAD: 'Fetch our reviews with get_reviews if available and summarise; if unavailable say so honestly.',
  MARKETING_LEAD: 'Use generate_content to draft a 2-sentence promotional post for our bakery.',
  OPERATIONS_LEAD: 'Check our Google Business profile info with get_business_info if available; otherwise state honestly what is missing.',
  GROWTH_LEAD: 'Use get_analytics for the last 30d and summarise in 3 bullets.',
  BUSINESS_AUDIT: 'Audit our website https://example.com with audit_website and give 3 findings.',
  MARKET_RESEARCH: 'Use web_search for "bakery industry trends" and summarise 3 trends; say if search returned nothing.',
  COMPETITOR_INTEL: 'Use web_search for "bakeries in Austin Texas" and list what competitor info you actually found.',
  KEYWORD_RESEARCH: 'Use analyze_keywords for keyword "sourdough bakery" location "Austin" and report the result honestly.',
  LOCAL_SEO: 'Run audit_website on https://example.com and give 3 local-SEO recommendations.',
  RANK_TRACKING: 'Run track_rankings for keyword "bakery near me" and report the exact status returned.',
  WEBSITE_SEO: 'Run audit_website on https://example.com and report score and top 3 issues.',
  REVIEW_MANAGEMENT: 'List our latest reviews with get_reviews; if the tool is unavailable say so honestly.',
  CUSTOMER_QA: 'Draft answers to 2 common customer questions about a bakery (hours, gluten-free). Do not send anything.',
  CRM_LEAD: 'Create a lead with create_lead for customerName "Jane Probe", email "jane.probe@example.com", notes "asked about catering".',
  CONTENT_STRATEGY: 'Use generate_content to write a 3-item content calendar for a bakery for next week.',
  GBP_POSTS: 'Draft a Google Business post about a weekend sourdough special. Do not publish without approval.',
  CREATIVE_MEDIA: 'Use generate_content (not image) to write 2 short Instagram captions for a bakery.',
  GBP_OPERATIONS: 'Read our Google Business info with get_business_info if available; otherwise say honestly what is required.',
  LOCATION_MANAGEMENT: 'Check our location data with get_business_info if available; otherwise say what is required.',
  AUTOMATION: 'Use get_analytics and propose 2 automation rules based on what you actually get back.',
  ANALYTICS: 'Use get_analytics for 30d and report exactly what data is available.',
  GROWTH_STRATEGY: 'Use get_analytics and web_search to propose 3 growth actions; flag anything not backed by data.',
  REPORTING: 'Use generate_report and summarise the report contents honestly.',
  CONVERSION_OPTIMIZATION: 'Run audit_website on https://example.com and suggest 3 conversion improvements.',
};
const ts = Date.now();
let r = await fetch(`${BASE}/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `agents${ts}@walkin.test`, password: ('Test'.repeat(8)), firstName: 'A', lastName: 'G' }) });
const token = (await j(r)).token;
const H = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
r = await fetch(`${BASE}/onboarding/complete`, { method: 'POST', headers: H, body: JSON.stringify({ businessName: 'Probe Bakery', industry: 'Bakery', phone: '+15551234567', website: 'https://example.com', plan: 'FREE_TRIAL', city: 'Austin' }) });
const businessId = (await j(r))?.data?.business?.id;
const ab = await j(await fetch(`${BASE}/agents?limit=100`, { headers: H }));
const agents = ab?.data?.items || ab?.data;
console.log('tenant agents:', agents.length, 'business', businessId);
const tasks = {};
for (const a of agents) {
  if (only && !only.includes(a.code)) continue;
  const b = await j(await fetch(`${BASE}/tasks`, { method: 'POST', headers: H, body: JSON.stringify({ agentId: a.id, businessId, type: 'validation', title: `validate ${a.code}`, input: { message: P[a.code] || 'Describe your role in one sentence.' }, maxRetries: 0 }) }));
  tasks[a.code] = b?.data?.id;
  await new Promise((s) => setTimeout(s, 300));
}
const results = {};
const deadline = Date.now() + 15 * 60_000;
for (const [code, id] of Object.entries(tasks)) {
  let t;
  while (Date.now() < deadline) {
    t = (await j(await fetch(`${BASE}/tasks/${id}`, { headers: H })))?.data;
    if (['COMPLETED', 'FAILED', 'CANCELLED'].includes(t?.status)) break;
    await new Promise((s) => setTimeout(s, 2500));
  }
  const ex = t?.executions?.[0] || {};
  const tr = ex.metadata?.toolResults || [];
  results[code] = {
    taskId: id, status: t?.status, error: t?.error, tokens: ex.tokensUsed, provider: ex.provider, model: ex.model, durationMs: ex.durationMs,
    tools: tr.map((x) => ({ name: x.name, success: x.success, error: x.error ? String(x.error).slice(0, 160) : null, out: JSON.stringify(x.output ?? null).slice(0, 220) })),
    output: String(typeof t?.output === 'string' ? t.output : JSON.stringify(t?.output)).slice(0, 700),
  };
  const x = results[code];
  console.log(`${code.padEnd(24)} ${String(x.status).padEnd(9)} tok=${String(x.tokens).padEnd(5)} ${x.provider}/${x.model} tools=[${x.tools.map((q) => q.name + (q.success ? '✓' : '✗')).join(',')}]${x.error ? ' ERR=' + x.error.slice(0, 80) : ''}`);
}
fs.writeFileSync(OUT, JSON.stringify({ businessId, tenantToken: 'redacted', results }, null, 1));
console.log('saved', OUT);

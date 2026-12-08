export const DEPARTMENTS = {
  INTELLIGENCE: { code: 'INTELLIGENCE', name: 'Business Intelligence', coordinator: 'INTELLIGENCE_LEAD', agents: ['BUSINESS_AUDIT', 'MARKET_RESEARCH', 'COMPETITOR_INTEL', 'KEYWORD_RESEARCH', 'BUSINESS_PROFILER'] },
  SEO: { code: 'SEO', name: 'Search Engine Optimization', coordinator: 'SEO_LEAD', agents: ['LOCAL_SEO', 'RANK_TRACKING', 'WEBSITE_SEO', 'CITATION_BUILDER', 'LOCAL_SEO_INTEL'] },
  REPUTATION: { code: 'REPUTATION', name: 'Reputation Management', coordinator: 'REPUTATION_LEAD', agents: ['REVIEW_MANAGEMENT', 'CUSTOMER_QA', 'CRM_LEAD', 'REVIEW_SYNC', 'REVIEW_GROWTH', 'REVIEW_INTEL', 'REVIEW_RESPONSE'] },
  MARKETING: { code: 'MARKETING', name: 'Marketing', coordinator: 'MARKETING_LEAD', agents: ['CONTENT_STRATEGY', 'GBP_POSTS', 'CREATIVE_MEDIA', 'POST_SCHEDULER', 'QR_CAMPAIGN'] },
  OPERATIONS: { code: 'OPERATIONS', name: 'Operations', coordinator: 'OPERATIONS_LEAD', agents: ['GBP_OPERATIONS', 'LOCATION_MANAGEMENT', 'AUTOMATION'] },
  GROWTH: { code: 'GROWTH', name: 'Growth', coordinator: 'GROWTH_LEAD', agents: ['ANALYTICS', 'GROWTH_STRATEGY', 'REPORTING', 'CONVERSION_OPTIMIZATION'] },
} as const;

export const AGENT_DEFINITIONS = {
  WALKIN_AI: {
    code: 'WALKIN_AI',
    name: 'WalkIn AI',
    department: null,
    description: 'Chief Growth Officer - Central autonomous intelligence coordinating all departments',
    permissionLevel: 'L2_EXECUTE',
    model: 'OPENAI_REASONING',
  },
  INTELLIGENCE_LEAD: { code: 'INTELLIGENCE_LEAD', name: 'Intelligence Lead', department: 'INTELLIGENCE', description: 'Coordinates business intelligence operations', permissionLevel: 'L1_GENERATE', model: 'OPENAI_FAST' },
  SEO_LEAD: { code: 'SEO_LEAD', name: 'SEO Lead', department: 'SEO', description: 'Coordinates SEO operations', permissionLevel: 'L1_GENERATE', model: 'OPENAI_FAST' },
  REPUTATION_LEAD: { code: 'REPUTATION_LEAD', name: 'Reputation Lead', department: 'REPUTATION', description: 'Coordinates reputation management', permissionLevel: 'L2_EXECUTE', model: 'OPENAI_FAST' },
  MARKETING_LEAD: { code: 'MARKETING_LEAD', name: 'Marketing Lead', department: 'MARKETING', description: 'Coordinates marketing operations', permissionLevel: 'L2_EXECUTE', model: 'OPENAI_FAST' },
  OPERATIONS_LEAD: { code: 'OPERATIONS_LEAD', name: 'Operations Lead', department: 'OPERATIONS', description: 'Coordinates operations', permissionLevel: 'L2_EXECUTE', model: 'OPENAI_FAST' },
  GROWTH_LEAD: { code: 'GROWTH_LEAD', name: 'Growth Lead', department: 'GROWTH', description: 'Coordinates growth strategy', permissionLevel: 'L1_GENERATE', model: 'OPENAI_FAST' },
  BUSINESS_AUDIT: { code: 'BUSINESS_AUDIT', name: 'Business Audit Agent', department: 'INTELLIGENCE', description: 'Performs comprehensive business profile audits', permissionLevel: 'L0_READ', model: 'OPENAI_FAST' },
  MARKET_RESEARCH: { code: 'MARKET_RESEARCH', name: 'Market Research Agent', department: 'INTELLIGENCE', description: 'Researches local market conditions and trends', permissionLevel: 'L1_GENERATE', model: 'OPENAI_FAST' },
  COMPETITOR_INTEL: { code: 'COMPETITOR_INTEL', name: 'Competitor Intelligence Agent', department: 'INTELLIGENCE', description: 'Analyzes competitor strategies and positioning', permissionLevel: 'L0_READ', model: 'OPENAI_FAST' },
  KEYWORD_RESEARCH: { code: 'KEYWORD_RESEARCH', name: 'Keyword Research Agent', department: 'INTELLIGENCE', description: 'Researches and analyzes keywords', permissionLevel: 'L1_GENERATE', model: 'OPENAI_FAST' },
  LOCAL_SEO: { code: 'LOCAL_SEO', name: 'Local SEO Agent', department: 'SEO', description: 'Optimizes local SEO signals', permissionLevel: 'L2_EXECUTE', model: 'OPENAI_FAST' },
  RANK_TRACKING: { code: 'RANK_TRACKING', name: 'Rank Tracking Agent', department: 'SEO', description: 'Tracks keyword rankings', permissionLevel: 'L0_READ', model: 'OPENAI_FAST' },
  WEBSITE_SEO: { code: 'WEBSITE_SEO', name: 'Website SEO Agent', department: 'SEO', description: 'Performs website SEO audits', permissionLevel: 'L0_READ', model: 'OPENAI_FAST' },
  REVIEW_MANAGEMENT: { code: 'REVIEW_MANAGEMENT', name: 'Review Management Agent', department: 'REPUTATION', description: 'Manages and responds to reviews', permissionLevel: 'L2_EXECUTE', model: 'OPENAI_FAST' },
  CUSTOMER_QA: { code: 'CUSTOMER_QA', name: 'Customer Q&A Agent', department: 'REPUTATION', description: 'Manages customer Q&A', permissionLevel: 'L2_EXECUTE', model: 'OPENAI_FAST' },
  CRM_LEAD: { code: 'CRM_LEAD', name: 'CRM and Lead Agent', department: 'REPUTATION', description: 'Manages CRM and lead nurturing', permissionLevel: 'L1_GENERATE', model: 'OPENAI_FAST' },
  CONTENT_STRATEGY: { code: 'CONTENT_STRATEGY', name: 'Content Strategy Agent', department: 'MARKETING', description: 'Develops content strategies', permissionLevel: 'L1_GENERATE', model: 'OPENAI_REASONING' },
  GBP_POSTS: { code: 'GBP_POSTS', name: 'GBP Posts Agent', department: 'MARKETING', description: 'Creates and publishes GBP posts', permissionLevel: 'L2_EXECUTE', model: 'OPENAI_FAST' },
  CREATIVE_MEDIA: { code: 'CREATIVE_MEDIA', name: 'Creative and Media Agent', department: 'MARKETING', description: 'Generates creative media content', permissionLevel: 'L2_EXECUTE', model: 'OPENAI_IMAGE' },
  GBP_OPERATIONS: { code: 'GBP_OPERATIONS', name: 'GBP Operations Agent', department: 'OPERATIONS', description: 'Manages GBP operations', permissionLevel: 'L2_EXECUTE', model: 'OPENAI_FAST' },
  LOCATION_MANAGEMENT: { code: 'LOCATION_MANAGEMENT', name: 'Location Management Agent', department: 'OPERATIONS', description: 'Manages business location data', permissionLevel: 'L2_EXECUTE', model: 'OPENAI_FAST' },
  AUTOMATION: { code: 'AUTOMATION', name: 'Automation Agent', department: 'OPERATIONS', description: 'Manages automation workflows', permissionLevel: 'L2_EXECUTE', model: 'OPENAI_FAST' },
  ANALYTICS: { code: 'ANALYTICS', name: 'Analytics Agent', department: 'GROWTH', description: 'Analyzes business performance', permissionLevel: 'L0_READ', model: 'OPENAI_FAST' },
  GROWTH_STRATEGY: { code: 'GROWTH_STRATEGY', name: 'Growth Strategy Agent', department: 'GROWTH', description: 'Develops growth strategies', permissionLevel: 'L1_GENERATE', model: 'OPENAI_REASONING' },
  REPORTING: { code: 'REPORTING', name: 'Reporting Agent', department: 'GROWTH', description: 'Generates business reports', permissionLevel: 'L0_READ', model: 'OPENAI_FAST' },
  CONVERSION_OPTIMIZATION: { code: 'CONVERSION_OPTIMIZATION', name: 'Conversion Optimization Agent', department: 'GROWTH', description: 'Optimizes conversion rates', permissionLevel: 'L1_GENERATE', model: 'OPENAI_FAST' },
  // Olympian §3 — the four agents the plan calls out as "the ones that are
  // missing". Each maps to already-implemented capability, not a no-op:
  // BUSINESS_PROFILER → the §1 strategy brain (classifier + playbook);
  // REVIEW_SYNC → §2.1 persist-live-reviews; CITATION_BUILDER → §5.4 NAP
  // module; POST_SCHEDULER → §2 content cadence (voice-gated).
  BUSINESS_PROFILER: { code: 'BUSINESS_PROFILER', name: 'Business Profiler Agent', department: 'INTELLIGENCE', description: 'Classifies the business (type/scale/area/goal) and builds its differentiated strategy playbook', permissionLevel: 'L1_GENERATE', model: 'OPENAI_REASONING' },
  REVIEW_SYNC: { code: 'REVIEW_SYNC', name: 'Review Sync Agent', department: 'REPUTATION', description: 'Pulls live reviews and persists them (with classified sentiment) into the review store the reply pipeline reads', permissionLevel: 'L1_GENERATE', model: 'OPENAI_FAST' },
  CITATION_BUILDER: { code: 'CITATION_BUILDER', name: 'Citation Builder Agent', department: 'SEO', description: 'Reconciles NAP across curated directories (audit + owner-confirm), GATED-honest when no live source is configured', permissionLevel: 'L1_GENERATE', model: 'OPENAI_FAST' },
  POST_SCHEDULER: { code: 'POST_SCHEDULER', name: 'Post Scheduler Agent', department: 'MARKETING', description: 'Drafts day-slice posts on the playbook cadence in the brand voice; publishes low-risk, holds offers for owner approval', permissionLevel: 'L2_EXECUTE', model: 'OPENAI_FAST' },
  // GBP Review Growth Engine — the five review-growth agents, each wired to a
  // real handler (review_campaign_analyze / review_insights_run /
  // keyword_opportunities / the existing reply pipeline), not a no-op.
  REVIEW_GROWTH: { code: 'REVIEW_GROWTH', name: 'GBP Review Growth Agent', department: 'REPUTATION', description: 'Monitors review activity + QR campaign performance where data exists; analyzes trends and sentiment shifts; recommends operational improvements and accurate review-velocity tactics', permissionLevel: 'L1_GENERATE', model: 'OPENAI_FAST' },
  REVIEW_INTEL: { code: 'REVIEW_INTEL', name: 'Review Intelligence Agent', department: 'REPUTATION', description: 'Analyzes synced customer feedback: recurring complaints, praised services, sentiment distribution; produces weekly insight summaries (honest counts only)', permissionLevel: 'L1_GENERATE', model: 'OPENAI_FAST' },
  REVIEW_RESPONSE: { code: 'REVIEW_RESPONSE', name: 'Review Response Agent', department: 'REPUTATION', description: 'Drafts relevant, professional replies to reviews; flags sensitive or urgent complaints for owner approval; publishing stays inside the existing two-step approval gate', permissionLevel: 'L2_EXECUTE', model: 'OPENAI_FAST' },
  QR_CAMPAIGN: { code: 'QR_CAMPAIGN', name: 'QR Campaign Agent', department: 'MARKETING', description: 'Analyzes review-QR campaign performance: scans, landing visits, Google link clicks (never counted as published reviews); recommends placement and CTA improvements', permissionLevel: 'L1_GENERATE', model: 'OPENAI_FAST' },
  LOCAL_SEO_INTEL: { code: 'LOCAL_SEO_INTEL', name: 'Local SEO Intelligence Agent', department: 'SEO', description: 'Analyzes the business profile for keyword opportunities (primary/secondary/local/service terms + intent); recommends accurate profile improvements; connects to authorized rank providers when available', permissionLevel: 'L1_GENERATE', model: 'OPENAI_FAST' },
} as const;

// Review-Growth entitlements (GBP Review Growth Engine, Phase 16) — per-plan
// limits enforced in the review-growth services, not the frontend:
//   maxQrCampaigns        — active review-QR campaigns per tenant
//   monthlyQrScans        — monthly scan/click/landing events per campaign
//                            (SOFT cap: events keep recording; the dashboard
//                            flags "limit reached" — no silent data loss)
//   aiWritingRequestsPerDay — hard daily cap on AI writing-assistant requests
export const PLANS = {
  FREE_TRIAL: { id: 'FREE_TRIAL', name: 'Free Trial', priceMonthly: 0, priceYearly: 0, maxBusinesses: 1, maxLocations: 1, maxAgents: 5, maxTasksPerDay: 50, maxApiCallsPerDay: 100, maxQrCampaigns: 1, monthlyQrScans: 1000, aiWritingRequestsPerDay: 5, features: ['basic_seo', 'basic_reviews'], trialDays: 7 },
  // Term-based pricing, aligned to grexa.ai (Discovery / Growth). priceMonthly
  // is the 6-month monthly equivalent (used for cost/quota math); terms[] is
  // the billable pricing.
  STARTER: { id: 'STARTER', name: 'Discovery', priceMonthly: 1167, priceYearly: 9999, terms: [{ cycle: 'SEMI_ANNUAL', months: 6, price: 6999 }, { cycle: 'YEARLY', months: 12, price: 9999 }], maxBusinesses: 1, maxLocations: 3, maxAgents: 10, maxTasksPerDay: 200, maxApiCallsPerDay: 500, maxQrCampaigns: 3, monthlyQrScans: 10000, aiWritingRequestsPerDay: 25, features: ['basic_seo', 'basic_reviews', 'gbp_posts', 'basic_reports'] },
  GROWTH: { id: 'GROWTH', name: 'Growth', priceMonthly: 5000, priceYearly: 60000, terms: [{ cycle: 'QUARTERLY', months: 3, price: 15000 }, { cycle: 'SEMI_ANNUAL', months: 6, price: 30000 }, { cycle: 'YEARLY', months: 12, price: 60000 }], maxBusinesses: 3, maxLocations: 10, maxAgents: 20, maxTasksPerDay: 1000, maxApiCallsPerDay: 5000, maxQrCampaigns: 10, monthlyQrScans: 100000, aiWritingRequestsPerDay: 100, features: ['all_seo', 'all_reviews', 'gbp_posts', 'competitor_intel', 'advanced_reports', 'whatsapp', 'crm'] },
  SCALE: { id: 'SCALE', name: 'Scale', priceMonthly: 7499, priceYearly: 74990, terms: [{ cycle: 'MONTHLY', months: 1, price: 7499 }], maxBusinesses: 10, maxLocations: 50, maxAgents: 20, maxTasksPerDay: 10000, maxApiCallsPerDay: 50000, maxQrCampaigns: 50, monthlyQrScans: 1000000, aiWritingRequestsPerDay: 500, features: ['all_features', 'priority_support', 'custom_agents', 'api_access'] },
  ENTERPRISE: { id: 'ENTERPRISE', name: 'Enterprise', priceMonthly: 0, priceYearly: 0, terms: [], maxBusinesses: 999, maxLocations: 999, maxAgents: 20, maxTasksPerDay: 999999, maxApiCallsPerDay: 999999, maxQrCampaigns: 999, monthlyQrScans: 9999999, aiWritingRequestsPerDay: 999999, features: ['all_features', 'dedicated_support', 'custom_development', 'sla'] },
} as const;

export const AI_MODELS = {
  OPENAI_FAST: 'gpt-4o',
  OPENAI_REASONING: 'gpt-4o',
  OPENAI_IMAGE: 'dall-e-3',
  ANTHROPIC_DEFAULT: 'claude-sonnet-4-20250514',
  DEEPSEEK_CHAT: 'deepseek-chat',
  DEEPSEEK_REASONER: 'deepseek-reasoner',
  OMNIMESH_DEFAULT: 'omnimesh-default',
} as const;

export const TASK_TIMEOUTS = {
  QUICK: 30000,
  STANDARD: 120000,
  HEAVY: 600000,
  RESEARCH: 1800000,
} as const;

// ── Strategy brain: business-type classification + per-type playbooks ──
// Same engine, different plan: classification is deterministic (no LLM in the
// hot path) so onboarding/cycle stay cheap; the LLM only *executes* the plan.

export type BusinessType = 'HYPER_LOCAL' | 'CITY_WIDE' | 'STATE_WIDE' | 'NATIONAL' | 'ONLINE_ONLY';

export const BUSINESS_TYPES: readonly BusinessType[] = ['HYPER_LOCAL', 'CITY_WIDE', 'STATE_WIDE', 'NATIONAL', 'ONLINE_ONLY'];

export interface ClassificationInput {
  industry?: string;
  city?: string | null;
  country?: string | null;
  locationCount?: number;
}

export interface BusinessClassification {
  businessType: BusinessType;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  reason: string;
}

/** Deterministic classification. LOW = show the owner a confirm screen. */
export function classifyBusinessType(input: ClassificationInput): BusinessClassification {
  const ind = String(input.industry || '').toUpperCase();
  const locations = Number(input.locationCount || 0);
  const hasCity = Boolean(input.city && String(input.city).trim());

  if (ind === 'MULTI_LOCATION' || locations > 1) {
    return { businessType: 'CITY_WIDE', confidence: 'HIGH', reason: `${locations || 'multiple'} locations — per-branch optimization` };
  }
  if (ind === 'MARKETING_AGENCY') {
    return { businessType: 'NATIONAL', confidence: 'MEDIUM', reason: 'B2B service clients — market likely extends beyond one city; confirm service area' };
  }
  if (ind === 'PROFESSIONAL_SERVICES') {
    return { businessType: 'STATE_WIDE', confidence: 'MEDIUM', reason: 'Professional services typically serve a state-wide or referral radius; confirm' };
  }
  if (ind === 'ONLINE_ONLY') {
    return { businessType: 'ONLINE_ONLY', confidence: 'HIGH', reason: 'No physical location — website + content is the primary asset' };
  }
  if (ind === 'HOME_SERVICES') {
    return { businessType: 'CITY_WIDE', confidence: 'MEDIUM', reason: 'Service-area business — usually a city radius; confirm coverage areas' };
  }
  // Walk-in / destination businesses: the customer comes to you.
  if (['PET_SERVICES', 'SALON_BEAUTY', 'RESTAURANT_CAFE', 'CLINIC', 'GYM_FITNESS', 'RETAIL'].includes(ind)) {
    return {
      businessType: 'HYPER_LOCAL',
      confidence: hasCity ? 'HIGH' : 'MEDIUM',
      reason: hasCity ? `Destination business in ${input.city} — local pack is the main growth lever` : 'Destination business — add the city to firm up the service radius',
    };
  }
  return { businessType: 'HYPER_LOCAL', confidence: 'LOW', reason: 'Unrecognized industry — defaulting to hyper-local; confirm the real service area' };
}

/** Per-type SEO playbook (injected into agent prompts; short on purpose). */
export const SEO_PLAYBOOKS: Record<BusinessType, { levers: string[]; keywords: string[]; cadence: string; kpi: string }> = {
  HYPER_LOCAL: {
    levers: ['GBP profile 100% complete', 'NAP citations (India tier-1: Justdial, Sulekha, IndiaMART)', 'Review velocity + sub-1-hour replies', '"near me" + emergency/24hr keywords'],
    keywords: ['{category} in {area}', '{category} near me', 'emergency {category} {area}'],
    cadence: '3 posts/week (tips, offers, availability); reply to every review within 1 hour',
    kpi: 'Local pack position 1-3 for category+area; review response rate 100%',
  },
  CITY_WIDE: {
    levers: ['One optimized GBP per branch', 'Branch-specific keywords + photos', 'City-level brand posts', 'Per-branch review campaigns'],
    keywords: ['{category} in {branch-area}', 'best {category} {city}', '{category} near {branch}'],
    cadence: '2 posts/week rotating branches; review solicitations per branch weekly',
    kpi: 'Each branch top-3 in its area; city brand term top-3',
  },
  STATE_WIDE: {
    levers: ['Brand + flagship GBP', 'Regional citation set (state + top cities)', 'Service-area landing pages', 'Regional review accumulation'],
    keywords: ['{category} {state}', '{category} {top cities}', 'top {category} firms {state}'],
    cadence: '1-2 posts/week + monthly regional campaign',
    kpi: 'Top-3 on state+category terms; NAP consistent across regions',
  },
  NATIONAL: {
    levers: ['Website + product/SEO content primary', 'GBP secondary (flagship + key metros)', 'Backlinks + brand searches', 'Product schema + reviews on marketplaces'],
    keywords: ['{product} in india', '{brand} + {product}', '{category} comparison/best-of'],
    cadence: 'Content engine: 2-4 posts/week; GBP posts 1/week',
    kpi: 'Page-1 for product terms; brand search volume growth',
  },
  ONLINE_ONLY: {
    levers: ['Product page SEO + schema', 'Content/blog for demand capture', 'Marketplace reviews', 'GBP only if any physical presence exists'],
    keywords: ['{product}', 'best {product} online', '{product} reviews'],
    cadence: 'Content engine: 3-5 posts/week; no local cadence',
    kpi: 'Organic traffic + conversion from page-1 product terms',
  },
};

// ── 90-day forward plan templates ──────────────────────────────────────
// The plan is the *why* behind the daily cycle: three phases that move a
// business from "profile is fixed" to "we dominate the local pack". Templates
// live here (not in an LLM prompt) so two clients of different businessType
// provably get different plans — same for the keyword shapes and cadence.

export type PlanLever =
  | 'GBP_COMPLETENESS'
  | 'REVIEWS'
  | 'CONTENT'
  | 'KEYWORDS'
  | 'CITATIONS'
  | 'RANKING'
  | 'WEBSITE';

export type PlanImpact = 'LOW' | 'MEDIUM' | 'HIGH';
export type PlanAutonomy = 'AUTO' | 'APPROVAL';

export interface PlanTemplateItem {
  lever: PlanLever;
  title: string;
  detail: string;
  /** What "done" looks like — measured, not vibes. */
  target: string;
  impact: PlanImpact;
  /** AUTO = the cycle may do it unattended; APPROVAL = owner signs off. */
  autonomy: PlanAutonomy;
  /** 0-1 position *within* the phase; converted to a day at build time. */
  at: number;
  /** Recommendation title this item closes, when a live rec exists. */
  closesRecommendationTitle?: string;
}

export interface PlanTemplatePhase {
  name: string;
  goal: string;
  kpi: string;
  target: string;
  items: PlanTemplateItem[];
}

export interface PlanTemplate {
  northStar: string;
  summary: string;
  /** Phase boundaries as fractions of the horizon (0, mid, late). */
  boundaries: [number, number, number];
  phases: [PlanTemplatePhase, PlanTemplatePhase, PlanTemplatePhase];
}

/**
 * Foundation (fix what's broken) → Growth (build the engine) →
 * Domination (compound and defend). Each type differs in levers, cadence and
 * targets — that difference is the acceptance criterion for §1.4.
 */
export const PLAN_TEMPLATES: Record<BusinessType, PlanTemplate> = {
  HYPER_LOCAL: {
    northStar: 'Top-3 in the local pack for the money keyword',
    summary:
      'A walk-in business lives or dies on the map pack. We fix the profile, then build review velocity and weekly content so Google keeps choosing this location for "{category} near me".',
    boundaries: [0, 0.33, 0.7],
    phases: [
      {
        name: 'Foundation',
        goal: 'Every field Google reads is complete and consistent, so the profile stops losing the easy rankings.',
        kpi: 'GBP completion score',
        target: '100% of verifiable fields present',
        items: [
          { lever: 'GBP_COMPLETENESS', title: 'Close every open profile gap', detail: 'Categories, hours, services, description, attributes — the audit lists exactly what is missing; we fill it via the GBP write API.', target: 'Completion 100%, 0 open profile recommendations', impact: 'HIGH', autonomy: 'AUTO', at: 0, closesRecommendationTitle: 'Set the primary category on your profile' },
          { lever: 'WEBSITE', title: 'Point the profile at a working website', detail: 'A profile with no site loses trust signals and click-through. Audit the site, fix anything blocking, then set websiteUri.', target: 'Website audit passes, URL live on profile', impact: 'HIGH', autonomy: 'AUTO', at: 0.25, closesRecommendationTitle: 'Link your website on the Google Business Profile' },
          { lever: 'CITATIONS', title: 'Fix NAP on the tier-1 directories', detail: 'Name, address and phone must match Google exactly on Justdial, Sulekha and IndiaMART; mismatches split the location signal.', target: 'Tier-1 directories reconciled, 0 mismatches', impact: 'HIGH', autonomy: 'APPROVAL', at: 0.55 },
          { lever: 'KEYWORDS', title: 'Track the "{category} in {area}" set', detail: 'Seed and track the money terms — category+area, "near me", emergency/24hr variants — so every later week has a baseline to beat.', target: '10 tracked keywords with a day-0 rank snapshot', impact: 'MEDIUM', autonomy: 'AUTO', at: 0.8, closesRecommendationTitle: 'No local keyword rankings tracked yet' },
        ],
      },
      {
        name: 'Growth',
        goal: 'Review velocity plus a steady posting cadence — the two signals that move a local pack position fastest.',
        kpi: 'New reviews per month + review response rate',
        target: '8+ new reviews/month, 100% replied within 24h',
        items: [
          { lever: 'REVIEWS', title: 'Run the review request loop', detail: 'Request reviews from recent customers, draft a reply to every one, auto-post positive replies and queue negative ones for the owner.', target: '8+ new reviews/month, 100% response rate', impact: 'HIGH', autonomy: 'AUTO', at: 0.05, closesRecommendationTitle: 'No reviews on record' },
          { lever: 'CONTENT', title: 'Publish 3 posts a week', detail: 'Tips, offers and availability on the playbook cadence; low-risk topics publish automatically, offers and events wait for approval.', target: '12 posts/month, all on-profile', impact: 'MEDIUM', autonomy: 'AUTO', at: 0.3 },
          { lever: 'GBP_COMPLETENESS', title: 'Add fresh photos monthly', detail: 'Profiles with recent photos get materially more direction requests; add real interior, team and work photos.', target: '4+ new photos/month', impact: 'MEDIUM', autonomy: 'APPROVAL', at: 0.55 },
          { lever: 'RANKING', title: 'Lift the money keyword into the top 3', detail: 'Weekly rank checks against the day-0 baseline; when a term stalls we adjust the post topics and profile keywords toward it.', target: 'Money keyword in local pack 1-3', impact: 'HIGH', autonomy: 'AUTO', at: 0.75 },
        ],
      },
      {
        name: 'Domination',
        goal: 'Defend the position: broader keyword coverage, more citations, and a review lead competitors cannot close.',
        kpi: 'Share of top-3 positions across the tracked set',
        target: '70%+ of tracked terms in the top 3',
        items: [
          { lever: 'KEYWORDS', title: 'Expand into long-tail and service terms', detail: 'Add the service and emergency variants the competition does not rank for, keeping each one tracked.', target: '25 tracked keywords, 70%+ top-3', impact: 'HIGH', autonomy: 'AUTO', at: 0.1 },
          { lever: 'CITATIONS', title: 'Build the tier-2 citation set', detail: 'Extend NAP coverage to Urban Company, Practo/Fresha (industry), Zomato/Swiggy where relevant.', target: 'Tier-2 directories live and matching', impact: 'MEDIUM', autonomy: 'APPROVAL', at: 0.4 },
          { lever: 'REVIEWS', title: 'Hold a 20-review lead on the nearest competitor', detail: 'Keep velocity above the local average so the lead compounds instead of plateauing.', target: 'Review count lead maintained month over month', impact: 'HIGH', autonomy: 'AUTO', at: 0.65 },
          { lever: 'WEBSITE', title: 'Ship a service-area landing page', detail: 'A page targeting the area terms the profile cannot carry alone, linked from the profile.', target: 'Landing page live and indexed', impact: 'MEDIUM', autonomy: 'APPROVAL', at: 0.85 },
        ],
      },
    ],
  },

  CITY_WIDE: {
    northStar: 'Every branch top-3 in its own area, plus the city brand term',
    summary:
      'Multiple locations means the plan is per-branch: one optimized profile each, branch-specific keywords and review campaigns, so the branches lift each other instead of competing.',
    boundaries: [0, 0.3, 0.68],
    phases: [
      {
        name: 'Foundation',
        goal: 'Each branch profile is complete, correctly located and pointed at the right page.',
        kpi: 'Branches at 100% completion',
        target: 'All branches complete, each with its own landing page',
        items: [
          { lever: 'GBP_COMPLETENESS', title: 'Audit and complete every branch profile', detail: 'Per-branch gap list from the audit; fill categories, hours, services and attributes for each.', target: '100% of branches complete', impact: 'HIGH', autonomy: 'AUTO', at: 0 },
          { lever: 'WEBSITE', title: 'Give each branch its own landing page', detail: 'A shared homepage dilutes branch relevance; each profile links to a page with that branch address, hours and photos.', target: '1 live page per branch, linked from its profile', impact: 'HIGH', autonomy: 'APPROVAL', at: 0.3 },
          { lever: 'KEYWORDS', title: 'Seed branch-specific keyword sets', detail: '"{category} in {branch-area}" per branch, plus the city brand term — tracked separately so a weak branch is visible.', target: 'Keyword set per branch + city term, all tracked', impact: 'MEDIUM', autonomy: 'AUTO', at: 0.6 },
          { lever: 'CITATIONS', title: 'Reconcile NAP per branch', detail: 'Directories often carry only the head office; add or correct the branch listings.', target: 'Tier-1 directories carry every branch', impact: 'MEDIUM', autonomy: 'APPROVAL', at: 0.85 },
        ],
      },
      {
        name: 'Growth',
        goal: 'Rotate content and review campaigns across branches so no location goes quiet.',
        kpi: 'Posts per branch per week + reviews per branch',
        target: '2 posts/branch/week, 4+ reviews/branch/month',
        items: [
          { lever: 'CONTENT', title: 'Rotate the posting cadence across branches', detail: 'Two posts a week per branch, rotating topics so the city sees a steady brand presence.', target: '2 posts/branch/week', impact: 'MEDIUM', autonomy: 'AUTO', at: 0.05 },
          { lever: 'REVIEWS', title: 'Per-branch review solicitations', detail: 'Weekly request loop per branch; replies drafted and posted so no branch falls behind on response rate.', target: '4+ reviews/branch/month, 100% replied', impact: 'HIGH', autonomy: 'AUTO', at: 0.35 },
          { lever: 'GBP_COMPLETENESS', title: 'Branch photo refresh', detail: 'Real photos for each location — storefront, interior, team — refreshed monthly.', target: '4+ photos/branch/month', impact: 'MEDIUM', autonomy: 'APPROVAL', at: 0.6 },
          { lever: 'RANKING', title: 'Lift the weakest branch into its top 3', detail: 'Rank checks per branch; the laggard gets the next content and review push.', target: 'Every branch in its area top-3', impact: 'HIGH', autonomy: 'AUTO', at: 0.8 },
        ],
      },
      {
        name: 'Domination',
        goal: 'Own the city brand term and hold top-3 across every branch simultaneously.',
        kpi: 'Branches in top-3 + city brand position',
        target: 'All branches top-3, city brand top-3',
        items: [
          { lever: 'KEYWORDS', title: 'Add city-level comparison and guide terms', detail: '"best {category} {city}" and neighbourhood variants beyond the branch sets.', target: 'City guide terms tracked and ranking', impact: 'HIGH', autonomy: 'AUTO', at: 0.1 },
          { lever: 'CONTENT', title: 'Publish monthly city campaigns', detail: 'One campaign a month tying the branches together (seasonal offer, city event) to build the brand term.', target: '12 city campaigns/year', impact: 'MEDIUM', autonomy: 'APPROVAL', at: 0.4 },
          { lever: 'REVIEWS', title: 'Balance review counts across branches', detail: 'Even out the counts so no single branch drags the pack position down.', target: 'Branch review counts within 20% of each other', impact: 'MEDIUM', autonomy: 'AUTO', at: 0.65 },
          { lever: 'CITATIONS', title: 'Tier-2 citation expansion', detail: 'Extend the branch-correct NAP set to the tier-2 directories.', target: 'Tier-2 coverage for all branches', impact: 'MEDIUM', autonomy: 'APPROVAL', at: 0.85 },
        ],
      },
    ],
  },

  STATE_WIDE: {
    northStar: 'Top-3 on state + category terms with a consistent regional NAP',
    summary:
      'A professional-services business wins on regional authority, not map proximity. The plan leads with the flagship profile and brand, then layers regional citations and service-area pages.',
    boundaries: [0, 0.32, 0.7],
    phases: [
      {
        name: 'Foundation',
        goal: 'The flagship profile and website carry the brand credibly before any regional push.',
        kpi: 'Flagship profile completion + website audit',
        target: '100% completion, website audit clean',
        items: [
          { lever: 'GBP_COMPLETENESS', title: 'Complete the flagship profile', detail: 'The main location is the brand anchor — close every gap the audit finds.', target: 'Completion 100%', impact: 'HIGH', autonomy: 'AUTO', at: 0 },
          { lever: 'WEBSITE', title: 'Fix the website trust and structure gaps', detail: 'Regional buyers check the site before calling; audit, fix, then link the profile.', target: 'Website audit passes', impact: 'HIGH', autonomy: 'AUTO', at: 0.25 },
          { lever: 'KEYWORDS', title: 'Track state and top-city terms', detail: '"{category} {state}", "{category} {top cities}" and comparison terms — the regional demand set.', target: '15 tracked regional keywords', impact: 'MEDIUM', autonomy: 'AUTO', at: 0.55 },
          { lever: 'CITATIONS', title: 'Build the regional citation set', detail: 'State business directories and the top cities, all matching the flagship NAP.', target: 'Regional directories live', impact: 'MEDIUM', autonomy: 'APPROVAL', at: 0.8 },
        ],
      },
      {
        name: 'Growth',
        goal: 'Service-area pages and a regional content cadence build authority the flagship alone cannot.',
        kpi: 'Indexed service-area pages + regional rankings',
        target: '1 page per top city, 2+ region terms in top-3',
        items: [
          { lever: 'WEBSITE', title: 'Ship service-area landing pages', detail: 'One page per top city with real local proof (cases, reviews, staff), linked from the profile.', target: '1 page per top city, all indexed', impact: 'HIGH', autonomy: 'APPROVAL', at: 0.05 },
          { lever: 'CONTENT', title: 'Weekly regional posting cadence', detail: 'One to two posts a week plus a monthly regional campaign.', target: '6+ posts/month', impact: 'MEDIUM', autonomy: 'AUTO', at: 0.35 },
          { lever: 'REVIEWS', title: 'Accumulate regional reviews', detail: 'Solicit reviews that name the city or service; replies drafted and posted consistently.', target: '6+ new reviews/month', impact: 'HIGH', autonomy: 'AUTO', at: 0.6 },
          { lever: 'RANKING', title: 'Lift the top region terms', detail: 'Track and push the two highest-value region terms toward the top 3.', target: '2+ region terms in top-3', impact: 'HIGH', autonomy: 'AUTO', at: 0.8 },
        ],
      },
      {
        name: 'Domination',
        goal: 'Hold state-wide top-3 and extend the brand into neighbouring demand.',
        kpi: 'State term position + brand search volume',
        target: 'State term top-3, brand volume growing',
        items: [
          { lever: 'KEYWORDS', title: 'Extend into adjacent states and metros', detail: 'Expand the tracked set where the firm genuinely serves, not vanity terms.', target: '30 tracked terms, 60%+ top-5', impact: 'MEDIUM', autonomy: 'AUTO', at: 0.1 },
          { lever: 'WEBSITE', title: 'Case-study and proof content', detail: 'Real outcomes published as case studies — the strongest regional-authority asset.', target: '1 case study/month', impact: 'HIGH', autonomy: 'APPROVAL', at: 0.45 },
          { lever: 'REVIEWS', title: 'Maintain review velocity above the regional average', detail: 'Keep the flow steady so the lead compounds.', target: 'Velocity above regional average', impact: 'MEDIUM', autonomy: 'AUTO', at: 0.7 },
          { lever: 'CITATIONS', title: 'Regional authority links', detail: 'Association and chamber listings that carry regional trust.', target: '5+ authority listings', impact: 'LOW', autonomy: 'APPROVAL', at: 0.9 },
        ],
      },
    ],
  },

  NATIONAL: {
    northStar: 'Page-1 organic for the core product terms',
    summary:
      'At national scale the website is the asset and GBP is secondary. The plan builds a content engine, product schema and reviews on the marketplaces buyers actually use.',
    boundaries: [0, 0.28, 0.65],
    phases: [
      {
        name: 'Foundation',
        goal: 'The site is technically sound and the product taxonomy is clear before content scales.',
        kpi: 'Website audit score + product schema coverage',
        target: 'Audit clean, schema on every product page',
        items: [
          { lever: 'WEBSITE', title: 'Fix the technical SEO foundation', detail: 'Crawlability, speed, canonical and title/meta gaps — the audit lists them; fix before writing content.', target: 'Website audit passes', impact: 'HIGH', autonomy: 'AUTO', at: 0 },
          { lever: 'WEBSITE', title: 'Add product schema to every product page', detail: 'Structured product data is what makes rich results and marketplace review syndication possible.', target: 'Schema on 100% of product pages', impact: 'HIGH', autonomy: 'AUTO', at: 0.3 },
          { lever: 'KEYWORDS', title: 'Map the product keyword universe', detail: 'Product, brand+product and comparison terms, tracked so the content engine has targets.', target: '40 tracked product terms', impact: 'MEDIUM', autonomy: 'AUTO', at: 0.6, closesRecommendationTitle: 'No local keyword rankings tracked yet' },
          { lever: 'REVIEWS', title: 'Reviews on the primary marketplace', detail: 'Marketplace reviews drive both conversion and syndicated rich results.', target: '20+ marketplace reviews', impact: 'MEDIUM', autonomy: 'APPROVAL', at: 0.85 },
        ],
      },
      {
        name: 'Growth',
        goal: 'A content engine that captures demand across the product and comparison terms.',
        kpi: 'Indexed content pieces + organic sessions',
        target: '2-4 posts/week, first page-1 terms',
        items: [
          { lever: 'CONTENT', title: 'Run the content engine at 2-4 posts a week', detail: 'Product guides, comparisons and use cases, each targeting a tracked term.', target: '10+ posts/month', impact: 'HIGH', autonomy: 'AUTO', at: 0.05 },
          { lever: 'RANKING', title: 'Track the first page-1 wins', detail: 'Weekly rank checks; when a term reaches page 2 the next posts reinforce it.', target: '5+ terms on page 1', impact: 'HIGH', autonomy: 'AUTO', at: 0.4 },
          { lever: 'GBP_COMPLETENESS', title: 'Maintain the flagship profile', detail: 'GBP is secondary nationally but still needs to be complete and current.', target: 'Flagship complete', impact: 'LOW', autonomy: 'AUTO', at: 0.65 },
          { lever: 'REVIEWS', title: 'Syndicate reviews into rich results', detail: 'Keep marketplace reviews flowing and linked through product schema.', target: 'Reviews visible in rich results', impact: 'MEDIUM', autonomy: 'APPROVAL', at: 0.85 },
        ],
      },
      {
        name: 'Domination',
        goal: 'Own page-1 for the product set and defend it with brand search.',
        kpi: 'Page-1 coverage + brand search volume',
        target: '60%+ of core product terms on page 1',
        items: [
          { lever: 'CONTENT', title: 'Scale into long-tail and comparison content', detail: 'Comparison, best-of and alternative pages for every product cluster.', target: '60%+ core terms page 1', impact: 'HIGH', autonomy: 'AUTO', at: 0.1 },
          { lever: 'WEBSITE', title: 'Build backlinks and brand mentions', detail: 'Authority links from industry publications and partner sites.', target: '10+ authority links', impact: 'HIGH', autonomy: 'APPROVAL', at: 0.45 },
          { lever: 'KEYWORDS', title: 'Track brand search volume', detail: 'Brand terms are the compounding asset; measure and grow them.', target: 'Brand volume up quarter over quarter', impact: 'MEDIUM', autonomy: 'AUTO', at: 0.7 },
          { lever: 'REVIEWS', title: 'Hold marketplace review leadership', detail: 'Stay ahead of the nearest competing product on review volume and rating.', target: 'Review lead maintained', impact: 'MEDIUM', autonomy: 'AUTO', at: 0.9 },
        ],
      },
    ],
  },

  ONLINE_ONLY: {
    northStar: 'Organic traffic and conversion from product terms',
    summary:
      'No storefront means no map pack. Everything rides on product pages, content and marketplace reputation, so the plan invests there and treats GBP as optional.',
    boundaries: [0, 0.3, 0.68],
    phases: [
      {
        name: 'Foundation',
        goal: 'Product pages and site structure are ready to convert organic demand.',
        kpi: 'Product page quality + site audit',
        target: 'Audit clean, every product page conversion-ready',
        items: [
          { lever: 'WEBSITE', title: 'Fix the site foundation', detail: 'Speed, crawlability and technical gaps before any content spend.', target: 'Website audit passes', impact: 'HIGH', autonomy: 'AUTO', at: 0 },
          { lever: 'WEBSITE', title: 'Make every product page conversion-ready', detail: 'Clear pricing, reviews, shipping and return info on the page — traffic that bounces is wasted.', target: '100% of product pages pass the conversion check', impact: 'HIGH', autonomy: 'APPROVAL', at: 0.3 },
          { lever: 'KEYWORDS', title: 'Seed the product term set', detail: 'Product, "best {product} online" and "{product} reviews" terms, tracked from day 0.', target: '25 tracked product terms', impact: 'MEDIUM', autonomy: 'AUTO', at: 0.6 },
          { lever: 'REVIEWS', title: 'Collect the first 20 marketplace reviews', detail: 'Reviews are the primary trust signal for online-only buyers.', target: '20+ marketplace reviews', impact: 'HIGH', autonomy: 'APPROVAL', at: 0.85 },
        ],
      },
      {
        name: 'Growth',
        goal: 'Content captures demand and the first product terms reach page 1.',
        kpi: 'Content volume + page-1 product terms',
        target: '3-5 posts/week, 3+ terms page 1',
        items: [
          { lever: 'CONTENT', title: 'Run the content engine at 3-5 posts a week', detail: 'Buying guides, comparisons and how-tos mapped to tracked terms.', target: '15+ posts/month', impact: 'HIGH', autonomy: 'AUTO', at: 0.05 },
          { lever: 'RANKING', title: 'Push the first terms to page 1', detail: 'Weekly tracking; reinforce anything on page 2 with fresh content and internal links.', target: '3+ product terms page 1', impact: 'HIGH', autonomy: 'AUTO', at: 0.4 },
          { lever: 'REVIEWS', title: 'Grow marketplace reviews steadily', detail: 'Post-purchase request loop so review volume keeps climbing.', target: '8+ new reviews/month', impact: 'MEDIUM', autonomy: 'AUTO', at: 0.65 },
          { lever: 'WEBSITE', title: 'Optimise the conversion funnel', detail: 'Measure where organic visitors drop and fix the biggest leak first.', target: 'Conversion rate up vs. baseline', impact: 'MEDIUM', autonomy: 'APPROVAL', at: 0.85 },
        ],
      },
      {
        name: 'Domination',
        goal: 'Own the product-term set and compound brand demand.',
        kpi: 'Page-1 coverage + organic revenue',
        target: '50%+ product terms page 1',
        items: [
          { lever: 'CONTENT', title: 'Scale comparison and alternative content', detail: 'The long-tail comparison terms are where online-only wins the cheapest traffic.', target: '50%+ product terms page 1', impact: 'HIGH', autonomy: 'AUTO', at: 0.1 },
          { lever: 'WEBSITE', title: 'Build authority links', detail: 'Industry publications, partner and affiliate listings.', target: '10+ authority links', impact: 'HIGH', autonomy: 'APPROVAL', at: 0.45 },
          { lever: 'REVIEWS', title: 'Hold review leadership in the category', detail: 'Rating and volume both above the nearest competitor.', target: 'Rating + volume lead', impact: 'MEDIUM', autonomy: 'AUTO', at: 0.7 },
          { lever: 'KEYWORDS', title: 'Track brand and non-brand split', detail: 'Brand search growth is the moat; measure it monthly.', target: 'Brand traffic share growing', impact: 'MEDIUM', autonomy: 'AUTO', at: 0.9 },
        ],
      },
    ],
  },
};

// Curated NAP (Name/Address/Phone) citation directories. The citation builder
// audits + creates listings here. GBP itself is the source of truth, not a
// citation target. Tier 1 = highest local-pack authority; 2 = strong; 3 =
// niche/B2B/long-tail. `region: 'IN'` entries target Indian local packs;
// 'GLOBAL' ones are cross-border authority (Yelp US, Bing, Apple, …).
export interface CitationDirectory {
  id: string;
  name: string;
  domain: string;
  region: 'IN' | 'GLOBAL';
  tier: 1 | 2 | 3;
  kind: 'general' | 'b2b' | 'industry';
}
export const CITATION_DIRECTORIES: readonly CitationDirectory[] = [
  // ── India — tier 1 (highest local-pack signal) ─────────────────────────
  { id: 'justdial', name: 'Justdial', domain: 'justdial.com', region: 'IN', tier: 1, kind: 'general' },
  { id: 'sulekha', name: 'Sulekha', domain: 'sulekha.com', region: 'IN', tier: 1, kind: 'general' },
  { id: 'indiamart', name: 'IndiaMART', domain: 'indiamart.com', region: 'IN', tier: 1, kind: 'b2b' },
  { id: 'chaturbhuj', name: 'Chaturbhuj', domain: 'chaturbhuj.com', region: 'IN', tier: 1, kind: 'general' },
  // ── India — tier 2 (strong) ────────────────────────────────────────────
  { id: 'tradeindia', name: 'TradeIndia', domain: 'tradeindia.com', region: 'IN', tier: 2, kind: 'b2b' },
  { id: 'indiayellow', name: 'IndiaYellow', domain: 'indiayellow.com', region: 'IN', tier: 2, kind: 'general' },
  { id: 'urbancompany', name: 'Urban Company', domain: 'urbancompany.com', region: 'IN', tier: 2, kind: 'industry' },
  { id: 'practo', name: 'Practo', domain: 'practo.com', region: 'IN', tier: 2, kind: 'industry' },
  { id: 'fresha', name: 'Fresha', domain: 'fresha.com', region: 'IN', tier: 2, kind: 'industry' },
  { id: 'zomato', name: 'Zomato', domain: 'zomato.com', region: 'IN', tier: 2, kind: 'industry' },
  { id: 'swiggy', name: 'Swiggy', domain: 'swiggy.com', region: 'IN', tier: 2, kind: 'industry' },
  // ── India — tier 3 (niche / long-tail) ─────────────────────────────────
  { id: 'mylocalguide', name: 'MyLocalGuide', domain: 'mylocalguide.com', region: 'IN', tier: 3, kind: 'general' },
  { id: 'indianewyellow', name: 'IndianNewYellow', domain: 'indianewyellow.com', region: 'IN', tier: 3, kind: 'general' },
  // ── Global — tier 1 (cross-border authority) ───────────────────────────
  { id: 'bing', name: 'Bing Places', domain: 'bingplaces.com', region: 'GLOBAL', tier: 1, kind: 'general' },
  { id: 'apple', name: 'Apple Business Connect', domain: 'businessconnect.apple.com', region: 'GLOBAL', tier: 1, kind: 'general' },
  { id: 'facebook', name: 'Facebook Business', domain: 'facebook.com', region: 'GLOBAL', tier: 1, kind: 'general' },
  // ── Global — tier 2 ────────────────────────────────────────────────────
  { id: 'yelp', name: 'Yelp', domain: 'yelp.com', region: 'GLOBAL', tier: 2, kind: 'general' },
  { id: 'tripadvisor', name: 'Tripadvisor', domain: 'tripadvisor.com', region: 'GLOBAL', tier: 2, kind: 'industry' },
  { id: 'foursquare', name: 'Foursquare', domain: 'foursquare.com', region: 'GLOBAL', tier: 2, kind: 'general' },
  { id: 'linkedin', name: 'LinkedIn Company', domain: 'linkedin.com', region: 'GLOBAL', tier: 2, kind: 'b2b' },
  { id: 'nextdoor', name: 'Nextdoor', domain: 'nextdoor.com', region: 'GLOBAL', tier: 2, kind: 'general' },
  { id: 'hotfrog', name: 'Hotfrog', domain: 'hotfrog.com', region: 'GLOBAL', tier: 2, kind: 'general' },
  { id: 'yellowpages', name: 'Yellow Pages (US)', domain: 'yellowpages.com', region: 'GLOBAL', tier: 2, kind: 'general' },
  // ── Global — tier 3 ────────────────────────────────────────────────────
  { id: 'yandex', name: 'Yandex Business', domain: 'yandex.com', region: 'GLOBAL', tier: 3, kind: 'general' },
  { id: 'baidu', name: 'Baidu Business', domain: 'baidu.com', region: 'GLOBAL', tier: 3, kind: 'general' },
  { id: 'mapquest', name: 'MapQuest', domain: 'mapquest.com', region: 'GLOBAL', tier: 3, kind: 'general' },
  { id: 'whitepages', name: 'WhitePages (US)', domain: 'whitepages.com', region: 'GLOBAL', tier: 3, kind: 'general' },
] as const;

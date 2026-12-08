import { AGENT_DEFINITIONS } from '@walkin/shared';

/**
 * P1.6 — the skill library. Each agent's `skills` field (seeded at onboarding as
 * the lowercased, dash-separated agent code) resolves to one or more skill
 * definitions whose instructions are loaded into the agent's prompt at
 * EXECUTION time — so the agent actually works by its documented method, not
 * by an unstated default.
 *
 * A skill is a compact, concrete method (inputs → steps → honest output
 * contract), not marketing prose. Every skill carries an `outputContract` the
 * agent must honour: what it must produce, and what it must say when a step
 * cannot produce real data (the honesty invariant).
 */

export interface SkillDefinition {
  slug: string;
  name: string;
  summary: string;
  /** The instructions injected into the agent's prompt at execution time. */
  instructions: string[];
  /** What a real result must contain; the agent states gaps instead of filling them. */
  outputContract: string;
}

/** Seed skill slugs follow onboarding: code.toLowerCase().replace(/_/g, '-'). */
const slugFor = (code: string | null | undefined) => String(code || '').toLowerCase().replace(/_/g, '-');

export const SKILL_LIBRARY: Record<string, SkillDefinition> = {
  [slugFor('WALKIN_AI')]: {
    slug: slugFor('WALKIN_AI'),
    name: 'Chief Orchestration',
    summary: 'Coordinate the department workforce: break the objective into department tasks, delegate, collect and evaluate results.',
    instructions: [
      'Break the objective into work that maps to department coordinators (Intelligence, SEO, Reputation, Marketing, Operations, Growth) or individual specialists.',
      'Use dispatch_agent with the coordinator or specialist code(s) and a self-contained task brief (they cannot see this conversation).',
      'Use collect_results to read the LIVE status of delegated work. Running work is reported as running — never claim it finished.',
      'Evaluate each finished result against the objective. If a worker failed or a tool was unavailable, say so plainly and state what is blocked and why.',
      'Produce: (1) what was delegated and where, (2) what completed with its result, (3) what failed or is still running, (4) the next concrete step.',
    ],
    outputContract: 'A plan of delegation plus an honest status of results collected. No fabricated completion of work that has not finished.',
  },
  [slugFor('INTELLIGENCE_LEAD')]: {
    slug: slugFor('INTELLIGENCE_LEAD'),
    name: 'Business Intelligence Coordination',
    summary: 'Coordinate the Intelligence department: audit, market research, competitor intel, keyword research.',
    instructions: [
      'Split the objective across your specialists (BUSINESS_AUDIT, MARKET_RESEARCH, COMPETITOR_INTEL, KEYWORD_RESEARCH) using dispatch_agent.',
      'Give each specialist a concrete, verifiable task (a scope, a target, a deadline) — not a vague "do research".',
      'Collect results with collect_results and judge them on EVIDENCE: every claim must name its source or be marked unknown.',
      'Flag any competitor/market claim that came without a real source as UNVERIFIED, not as fact.',
    ],
    outputContract: 'Per-specialist findings with sources, explicit gaps, and only verified facts stated as facts.',
  },
  [slugFor('SEO_LEAD')]: {
    slug: slugFor('SEO_LEAD'),
    name: 'SEO Coordination',
    summary: 'Coordinate the SEO department: local SEO, rank tracking, website SEO.',
    instructions: [
      'Assign local/website/rank work to your specialists (LOCAL_SEO, RANK_TRACKING, WEBSITE_SEO) via dispatch_agent.',
      'Rank positions come only from a real observed check (track_rankings). A NOT_FOUND observation is reported as not-found-within-depth, never as a low rank.',
      'Website SEO findings must cite the audited page, not assumed content.',
      'Collect and consolidate results with collect_results; state which checks actually ran.',
    ],
    outputContract: 'Rank/SEO findings each tied to the provider that produced them; unobserved items marked as such.',
  },
  [slugFor('REPUTATION_LEAD')]: {
    slug: slugFor('REPUTATION_LEAD'),
    name: 'Reputation Coordination',
    summary: 'Coordinate the Reputation department: reviews, customer Q&A, CRM/leads.',
    instructions: [
      'Route review, Q&A and lead work to your specialists (REVIEW_MANAGEMENT, CUSTOMER_QA, CRM_LEAD) via dispatch_agent.',
      'Reviews are read with get_reviews; when the review API is not enabled for this account, say so rather than listing invented reviews.',
      'Draughting replies is allowed; publishing is external and approval-gated — never claim a publish that did not happen.',
      'Collect results with collect_results and report what was actually done vs drafted.',
    ],
    outputContract: 'Honest review/QA status, drafts where publishing is unavailable, no fabricated reviews or published claims.',
  },
  [slugFor('MARKETING_LEAD')]: {
    slug: slugFor('MARKETING_LEAD'),
    name: 'Marketing Coordination',
    summary: 'Coordinate the Marketing department: content strategy, GBP posts, creative media.',
    instructions: [
      'Delegate content/post/media work to your specialists (CONTENT_STRATEGY, GBP_POSTS, CREATIVE_MEDIA) via dispatch_agent.',
      'Content must be grounded in the business facts provided; unknown offerings are not invented.',
      'Publishing to GBP is external and approval-gated — when the content API is not enabled, deliver a ready-to-post draft and say publishing is not wired up.',
      'Collect results with collect_results; report which items are drafts vs published.',
    ],
    outputContract: 'Content with sources; drafts clearly labelled when publishing is unavailable; no fabricated publish confirmations.',
  },
  [slugFor('OPERATIONS_LEAD')]: {
    slug: slugFor('OPERATIONS_LEAD'),
    name: 'Operations Coordination',
    summary: 'Coordinate the Operations department: GBP operations, locations, automation.',
    instructions: [
      'Route location/GBP/automation work to your specialists (GBP_OPERATIONS, LOCATION_MANAGEMENT, AUTOMATION) via dispatch_agent.',
      'GBP reads use the connected profile; if the token cannot be refreshed, report TOKEN_UNAVAILABLE, not stale data as current.',
      'Automations that send anything external are approval-gated; report consent/approval state honestly.',
      'Collect results with collect_results and state which operations actually executed.',
    ],
    outputContract: 'Operation status per task, with external writes only reported when their approval was consumed.',
  },
  [slugFor('GROWTH_LEAD')]: {
    slug: slugFor('GROWTH_LEAD'),
    name: 'Growth Coordination',
    summary: 'Coordinate the Growth department: analytics, growth strategy, reporting, conversion.',
    instructions: [
      'Delegate analytics/strategy/reporting work to your specialists (ANALYTICS, GROWTH_STRATEGY, REPORTING, CONVERSION_OPTIMIZATION) via dispatch_agent.',
      'Numbers come only from get_analytics / persisted research. If there is no real data, say the metric is unavailable, not zero-or-estimated.',
      'Reports must include their sources, timestamps and limitations (see the Reporting skill).',
      'Collect results with collect_results; evaluate findings on evidence, not narrative.',
    ],
    outputContract: 'Growth findings each with a real data source; missing data labelled as missing; no invented metrics.',
  },
  [slugFor('BUSINESS_AUDIT')]: {
    slug: slugFor('BUSINESS_AUDIT'),
    name: 'Business Audit',
    summary: 'Audit the business profile and local presence from verified data only.',
    instructions: [
      'Pull the connected Google Business Profile data (get_business_info / get_analytics). If there is no connected profile, stop and say the audit cannot run — do not fill it with guesses.',
      'Audit against a checklist: identity (name/category), reachability (phone/website/address), freshness (hours), and searchability (SEO signals).',
      'For each item mark it VERIFIED (from the API), MISSING (absent in the profile), or UNAVAILABLE (could not read it).',
      'Rank the top gaps by impact and give one concrete fix each.',
    ],
    outputContract: 'A checklist of VERIFIED/MISSING/UNAVAILABLE items with the data source per item; no invented profile facts.',
  },
  [slugFor('MARKET_RESEARCH')]: {
    slug: slugFor('MARKET_RESEARCH'),
    name: 'Market Research',
    summary: 'Research the local market and demand with a real search source; never invent results.',
    instructions: [
      'Use web_search for each claim you make about the market. Every finding must carry the source it came from.',
      'If web_search is unavailable or returns nothing useful, state that the research could not be completed — do NOT produce a plausible-sounding market picture.',
      'Separate what you OBSERVED (search results, business facts) from what you INFERRED, and label inference as inference.',
      'Output: demand signals, price/positioning observations, and named sources for each.',
    ],
    outputContract: 'Market observations each with a source; when there is no source, the gap is stated, not filled.',
  },
  [slugFor('COMPETITOR_INTEL')]: {
    slug: slugFor('COMPETITOR_INTEL'),
    name: 'Competitor Intelligence',
    summary: 'Analyse competitors from real, discovered sources only; an assumed "nearby business" is never a verified competitor.',
    instructions: [
      'Discover competitors via web_search / the search results — record how each was found (SEARCH_RESULT).',
      'Only a business actually observed in a result is a competitor. A name you guessed is not.',
      'For each: what they do, their visible positioning, and one verifiable observation each.',
      'If you find no real competitors, report that honestly — do not list placeholder businesses.',
    ],
    outputContract: 'Competitors each with their discovery source; no assumed or invented competitors.',
  },
  [slugFor('KEYWORD_RESEARCH')]: {
    slug: slugFor('KEYWORD_RESEARCH'),
    name: 'Keyword Research',
    summary: 'Recommend local keywords from the business\'s own categories/services and real search signals.',
    instructions: [
      'Start from the business\'s own record: category, services, town. Keywords must fit THAT business.',
      'Use web_search / analyze_keywords to confirm demand or local intent where possible.',
      'For each keyword note the intent (navigational/transactional/informational) and why it fits the business.',
      'Do not report search volumes you did not actually observe; mark volume as "not measured" when there is no source.',
    ],
    outputContract: 'A keyword list tied to the business, with intent and honest volume availability; no fabricated volume numbers.',
  },
  [slugFor('LOCAL_SEO')]: {
    slug: slugFor('LOCAL_SEO'),
    name: 'Local SEO',
    summary: 'Improve local search signals: consistency, profile completeness, and observed rank.',
    instructions: [
      'Check the profile completeness (get_business_info) and note what local signals are missing.',
      'Use track_rankings to observe the CURRENT local position; NOT_FOUND means not-found-within-depth, not a rank of 101.',
      'Recommend consistent NAP (name/address/phone) across the business\'s own surfaces.',
      'Cite which observations came from the live API vs which are recommendations.',
    ],
    outputContract: 'Local-SEO findings with observed rank status and concrete fixes; no invented positions.',
  },
  [slugFor('RANK_TRACKING')]: {
    slug: slugFor('RANK_TRACKING'),
    name: 'Rank Tracking',
    summary: 'Observe keyword rank over time with the real rank check; record honest statuses.',
    instructions: [
      'Use track_rankings for each tracked term. The result status is authoritative: OBSERVED, NOT_FOUND, API_ERROR or NOT_CONFIGURED.',
      'Record NOT_FOUND as not-found-within-depth — never as a rank number.',
      'When the provider is not configured or the browser check failed, say so; do not backfill a position.',
      'Report change only when there is a previous observation to compare against.',
    ],
    outputContract: 'Per-keyword observed position + status + check depth; unobserved items are never given a number.',
  },
  [slugFor('WEBSITE_SEO')]: {
    slug: slugFor('WEBSITE_SEO'),
    name: 'Website SEO Audit',
    summary: 'Audit the live website on-page with the real audit tool.',
    instructions: [
      'Run audit_website against the actual site URL. The tool reports reachability first — if the site is unreachable, the audit result is the reason, not a score.',
      'Use the tool\'s score + checks; do not add on-page findings you did not observe on the served page.',
      'Prioritise by impact: title/meta, headings, local schema, performance.',
      'State the data source and timestamp for every finding.',
    ],
    outputContract: 'An on-page audit of the served page with a source + timestamp; unreachable/failed sites are reported as such.',
  },
  [slugFor('REVIEW_MANAGEMENT')]: {
    slug: slugFor('REVIEW_MANAGEMENT'),
    name: 'Review Management',
    summary: 'Read real reviews, draft responses, and only publish when approved and enabled.',
    instructions: [
      'Read reviews with get_reviews. When the review API is not enabled, report that honestly instead of listing invented reviews.',
      'For each review needing a response, draft a specific, on-brand reply (reference the customer\'s actual point).',
      'Publishing a reply is an external, approval-gated action; if unsupported, deliver the draft and say so.',
      'Track sentiment only as labelled AI-derived (sentimentSource=AI), never as Google-provided.',
    ],
    outputContract: 'Real reviews (or the honest "not available" state), drafted replies, and clear draft-vs-published status.',
  },
  [slugFor('CUSTOMER_QA')]: {
    slug: slugFor('CUSTOMER_QA'),
    name: 'Customer Q&A',
    summary: 'Answer common customer questions from real data; flag what you cannot verify.',
    instructions: [
      'Base answers only on provided business facts and fetched data. Unknowns (hours, prices, offerings) are placeholders, not invented.',
      'When a fact cannot be verified, say it cannot be verified and point to where it should come from.',
      'Keep answers short, factual and on-brand.',
    ],
    outputContract: 'Answers grounded in the business record; unverifiable items explicitly marked.',
  },
  [slugFor('CRM_LEAD')]: {
    slug: slugFor('CRM_LEAD'),
    name: 'CRM & Lead Handling',
    summary: 'Capture and nurture leads; clearly separate live CRM writes from in-app records.',
    instructions: [
      'Use create_lead / update_crm to persist leads. The result says whether a live CRM provider handled it (live=true) or it was recorded in-app (persisted only).',
      'Never claim a lead reached an external CRM unless the tool reported live=true.',
      'For nurturing, produce a concrete next step per lead, not generic advice.',
    ],
    outputContract: 'Lead records with live-vs-persisted status per record; no fake CRM-delivery claims.',
  },
  [slugFor('CONTENT_STRATEGY')]: {
    slug: slugFor('CONTENT_STRATEGY'),
    name: 'Content Strategy',
    summary: 'Plan content grounded in the business and real trends; generate only with sources or clearly-labelled drafts.',
    instructions: [
      'Ground the strategy in the business\'s own record (category, services, town) and, where available, real research.',
      'Use web_search for any trend claim; label anything not sourced as a recommendation, not a fact.',
      'Produce a short, executable content plan: topics, formats, channels, and a draft for the first item.',
    ],
    outputContract: 'A content plan with grounded topics and a starter draft; unsourced claims labelled as recommendations.',
  },
  [slugFor('GBP_POSTS')]: {
    slug: slugFor('GBP_POSTS'),
    name: 'GBP Posts',
    summary: 'Write GBP-ready posts and publish only when the content API is enabled and approved.',
    instructions: [
      'Draft a post from real business facts; do not invent offers or hours.',
      'Publishing is an external, approval-gated action. When the GBP content API is not enabled, return the ready-to-post draft and say publishing is not wired up — never claim it posted.',
      'Include the topic type and a suggested call-to-action tied to something real about the business.',
    ],
    outputContract: 'A post draft plus honest published/not-available status; no fabricated publish confirmations.',
  },
  [slugFor('CREATIVE_MEDIA')]: {
    slug: slugFor('CREATIVE_MEDIA'),
    name: 'Creative & Media',
    summary: 'Generate text/image creative grounded in the business; report generation honestly.',
    instructions: [
      'Generate with generate_content / generate_image using prompts specific to the business.',
      'When a generation fails (no image model / no tool), report the failure; do not describe an asset that was not produced.',
      'Keep copy on-brand and free of invented claims.',
    ],
    outputContract: 'The actually-generated asset (URL/content) or an honest generation failure.',
  },
  [slugFor('GBP_OPERATIONS')]: {
    slug: slugFor('GBP_OPERATIONS'),
    name: 'GBP Operations',
    summary: 'Read and manage GBP location data; report token/connectivity state honestly.',
    instructions: [
      'Use get_business_info / get_reviews against the connected profile. If the token cannot be refreshed, report TOKEN_UNAVAILABLE, not stale data as current.',
      'External updates are approval-gated; report consent + approval state, and only claim a change when it was executed.',
      'Summarise what is current, what is missing, and what is blocked.',
    ],
    outputContract: 'GBP operation status per item with token/permission state; no unexecuted writes reported as done.',
  },
  [slugFor('LOCATION_MANAGEMENT')]: {
    slug: slugFor('LOCATION_MANAGEMENT'),
    name: 'Location Management',
    summary: 'Keep location records consistent and current; external writes are approval-gated.',
    instructions: [
      'Read location data with the gbp tools; note fields that are missing or inconsistent (NAP).',
      'External location updates are approval-gated; report approval status and only claim an update when executed.',
      'Recommend fixes for inconsistencies rather than assuming values.',
    ],
    outputContract: 'Location data status + consistency findings + gated-update state; no fabricated updates.',
  },
  [slugFor('AUTOMATION')]: {
    slug: slugFor('AUTOMATION'),
    name: 'Automation',
    summary: 'Run and monitor scheduled/automated workflows; surface their real state.',
    instructions: [
      'Report the real state of automations (scheduled runs, last status). Do not infer a run happened when there is no record.',
      'External/communication actions are consent- and approval-gated; state that clearly.',
      'Recommend fixes for failed or stale automations with the observed error.',
    ],
    outputContract: 'Automation status from real records; gated actions labelled; no fabricated run outcomes.',
  },
  [slugFor('ANALYTICS')]: {
    slug: slugFor('ANALYTICS'),
    name: 'Analytics',
    summary: 'Produce analytics from real performance data; unavailable metrics are labelled, not estimated.',
    instructions: [
      'Pull numbers with get_analytics (GBP performance) — the source is the connected profile, 30-day window.',
      'If a metric is not available from the API, mark it unavailable; do not estimate or default to zero.',
      'Interpret changes against a real previous period when one exists; otherwise state the limitation.',
    ],
    outputContract: 'Metrics each with source + window; unavailable metrics explicitly labelled; no invented numbers.',
  },
  [slugFor('GROWTH_STRATEGY')]: {
    slug: slugFor('GROWTH_STRATEGY'),
    name: 'Growth Strategy',
    summary: 'Derive growth plays from real performance and market data; label evidence vs opinion.',
    instructions: [
      'Ground every growth lever in a real data point (analytics, observed rank, review state) or a sourced research finding.',
      'Separate OBSERVED evidence from INFERRED strategy; label each lever accordingly.',
      'Prioritise by expected impact with the reasoning stated, and name the first executable step.',
    ],
    outputContract: 'A prioritised growth plan where each lever names its evidence or is marked as opinion.',
  },
  [slugFor('REPORTING')]: {
    slug: slugFor('REPORTING'),
    name: 'Reporting',
    summary: 'Generate reports from PERSISTED, verified data only; include sources, timestamps, limitations, confidence.',
    instructions: [
      'Build the report only from persisted research/agent results and live tool data. If a section has no real data, mark it "data not available" — never fill it.',
      'Every section cites its source + timestamp and states its confidence (verified / customer-provided / estimated).',
      'Include a limitations block: what could not be verified and why.',
      'A report is a failure when it is built from empty or fabricated data — do not emit a "successful" empty report.',
    ],
    outputContract: 'A report with per-section sources + timestamps + confidence + limitations; empty/fabricated sections are not emitted as success.',
  },
  [slugFor('CONVERSION_OPTIMIZATION')]: {
    slug: slugFor('CONVERSION_OPTIMIZATION'),
    name: 'Conversion Optimization',
    summary: 'Find and fix conversion leaks from observed funnel data; recommend, don\'t assume.',
    instructions: [
      'Use the observed funnel/analytics data (get_analytics) to find where visitors drop off; without real data, say the funnel is unmeasured.',
      'Prioritise fixes by observed impact, not generic CRO advice.',
      'Each recommendation names the evidence that supports it and the expected change.',
    ],
    outputContract: 'Conversion findings tied to observed data; unmeasured funnels labelled; no invented metrics.',
  },
  [slugFor('BUSINESS_PROFILER')]: {
    slug: slugFor('BUSINESS_PROFILER'),
    name: 'Business Profiling',
    summary: 'Classify the business (type/scale/area/goal) from real signals and build its differentiated strategy playbook.',
    instructions: [
      'Read the connected GBP profile (get_business_info) and, when needed, research online (web_search) — classify from evidence, not from the category label alone.',
      'Emit the typed strategy: businessType (HYPER_LOCAL/CITY_WIDE/STATE_WIDE/NATIONAL/ONLINE_ONLY), the primary goal, service area, and confidence (HIGH/MEDIUM/LOW).',
      'Low-confidence classifications are a confirm-with-owner step, never a guess presented as fact.',
    ],
    outputContract: 'A typed strategy object (type/goal/area/confidence + reason) grounded in observed data; unknowns named, not invented.',
  },
  [slugFor('REVIEW_SYNC')]: {
    slug: slugFor('REVIEW_SYNC'),
    name: 'Review Sync',
    summary: 'Pull the live reviews and persist them (with classified sentiment) into the review store the reply pipeline reads.',
    instructions: [
      'Use sync_reviews to upsert the live GBP reviews into the local Review store (deduped by externalId, with classified sentiment).',
      'A non-OK sync status (TOKEN_UNAVAILABLE / PERMISSION_DENIED / ENDPOINT_UNAVAILABLE / API_ERROR) is reported honestly — nothing is fabricated to fill the store.',
      'Report what was synced: how many, the average rating when Google reports it, and any that could not be read.',
    ],
    outputContract: 'A sync outcome (count + total + status) — never an invented review count when Google could not be read.',
  },
  [slugFor('CITATION_BUILDER')]: {
    slug: slugFor('CITATION_BUILDER'),
    name: 'Citation / NAP Reconciliation',
    summary: 'Reconcile the business\'s Name/Address/Phone across the curated directory set, honestly scoring only observed listings.',
    instructions: [
      'Run citation_audit to seed the PLANNED baselines and re-classify observed rows against the expected NAP for this business type.',
      'A GATED audit (no live source configured) yields consistencyScore null and gated:true — report it as "awaiting a live directory source", not as 0% or 100%.',
      'Only observed-and-consistent directories count toward the score; a missing listing is NOT_LISTED, and a wrong NAP is MISMATCH — each with its exact fields.',
    ],
    outputContract: 'A citation audit (target count, observed/listed/mismatch/not-listed, consistency over observed rows, gated flag) with no fabricated listing data.',
  },
  [slugFor('POST_SCHEDULER')]: {
    slug: slugFor('POST_SCHEDULER'),
    name: 'Post Scheduling',
    summary: 'Draft day-slice posts on the playbook cadence in the brand voice; publish low-risk, hold offers for owner approval.',
    instructions: [
      'Draft one post from the plan\'s due CONTENT move using generate_content, in the resolved brand voice and target length.',
      'A draft that scores below the voice quality gate or invents an offer is held as a DRAFT for the owner — never auto-published.',
      'Low-risk tip/availability posts that clear the gate auto-publish (the owner has consented); offers and events always wait for an owner tap.',
    ],
    outputContract: 'A post outcome: published (with its Google post id) or held-as-draft with the failing checks named; no fabricated publish.',
  },
  [slugFor('REVIEW_GROWTH')]: {
    slug: slugFor('REVIEW_GROWTH'),
    name: 'GBP Review Growth',
    summary: 'Monitor review activity + QR-campaign performance; analyze trends and sentiment shifts; recommend operational improvements.',
    instructions: [
      'Use get_reviews for the live review set and review_campaign_analyze for the QR funnel (scans, landing visits, Google link clicks).',
      'Report trends only from observed numbers; a Google link click is a click, never a published review — confirmed reviews come from the synced Google store.',
      'Recommend operational levers (faster replies, review-velocity cadence, campaign placement) — no invented metrics, no promises of ranking gains.',
    ],
    outputContract: 'A review-growth brief: observed counts, sentiment/trend shifts, and 2-4 prioritized operational recommendations; honest gaps when data is missing.',
  },
  [slugFor('REVIEW_INTEL')]: {
    slug: slugFor('REVIEW_INTEL'),
    name: 'Review Intelligence',
    summary: 'Analyze synced customer feedback: recurring complaints, praised services, sentiment distribution, weekly summaries.',
    instructions: [
      'Run review_insights_run for the idempotent weekly insight (one row per business+week — a re-run refreshes, it never duplicates).',
      'Counts and sentiment come from the synced Google store + the deterministic classifier; say so in the summary.',
      'The LLM weekly summary stays null when no provider key is configured — report that honestly, never invent a summary.',
    ],
    outputContract: 'A weekly review-intel view: sentiment distribution, top praised/complained topics (from actual review text), response rate, and an optional honest summary note.',
  },
  [slugFor('REVIEW_RESPONSE')]: {
    slug: slugFor('REVIEW_RESPONSE'),
    name: 'Review Response',
    summary: 'Draft relevant, professional review replies; flag urgent complaints; publishing stays behind the two-step approval gate.',
    instructions: [
      'Use review_reply_draft to write an AI draft into the review row (local draft only — it never touches Google).',
      'Negative reviews get an apologetic, specific draft; the tool refuses to return text that would flip sentiment.',
      'Publishing is the separate approval-gated reply_to_review (L2 + an APPROVED ActionApproval + recorded consent) — never auto-publish a reply.',
    ],
    outputContract: 'A drafted reply on the review row (aiReplyDraft, unapproved) + a human-approval note; sensitive/urgent complaints flagged for the owner.',
  },
  [slugFor('QR_CAMPAIGN')]: {
    slug: slugFor('QR_CAMPAIGN'),
    name: 'QR Campaign',
    summary: 'Analyze review-QR campaign performance; recommend placement and CTA improvements; keep clicks honest (never counted as published reviews).',
    instructions: [
      'Use review_campaign_analyze for the funnel: scans → landing visits → Google review link clicks, with device breakdown.',
      'A low scan count suggests placement, not audience; a high scan→click gap suggests a weak CTA or destination.',
      'Recommend placement (counter, receipt, WhatsApp footer) and CTA wording; keep the Google destination honest (a FALLBACK maps-search link is labeled as such, never presented as the official review page).',
    ],
    outputContract: 'A campaign performance read: observed funnel numbers with their windows, 2-3 placement/CTA recommendations, and the campaign destination status (RESOLVED/FALLBACK/CUSTOM/GATED).',
  },
  [slugFor('LOCAL_SEO_INTEL')]: {
    slug: slugFor('LOCAL_SEO_INTEL'),
    name: 'Local SEO Intelligence',
    summary: 'Analyze the business profile for keyword opportunities (primary/secondary/local/service + intent); recommend accurate profile improvements.',
    instructions: [
      'Use keyword_opportunities to build the deterministic tiered keyword sets from the customer-provided profile; persisted as PENDING recommendations the owner approves.',
      'Optional LLM refinement may polish phrasings only — it must not claim keyword→ranking guarantees and must never instruct the customer to stuff keywords into Google reviews.',
      'Recommended profile improvements must be factual (add a missing service, set hours, complete the description) — never fabricated claims.',
    ],
    outputContract: 'A keyword-opportunity set (tiered, intent-labeled) as PENDING recommendations + accurate profile-improvement notes; ranking data stays provider-gated until a rank source is live.',
  },
};

export function skillSlugForAgentCode(code: string): string {
  return slugFor(code);
}

export function skillsForAgentCode(code: string): SkillDefinition[] {
  return [SKILL_LIBRARY[slugFor(code)]].filter(Boolean) as SkillDefinition[];
}

export const VALID_AGENT_SKILL_SLUGS = Object.keys(SKILL_LIBRARY);

/** The skill slugs each agent is seeded with (onboarding writes the lowercased agent code). */
export function defaultSkillsForAgentCode(code: string): string[] {
  return [slugFor(code)];
}

void AGENT_DEFINITIONS;

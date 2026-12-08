# WalkIn Engine — Olympian GBP Platform
## Complete Build Plan

**Version:** 1.0  
**Date:** 2026-11-18  
**Role:** Senior GBP SEO Manager + Lead Developer  
**Objective:** Build the world's most autonomous local business growth platform — AI-driven end-to-end GBP management that delivers measurable ranking improvements for every client.

---

# TABLE OF CONTENTS

1. [Executive Summary](#1-executive-summary)
2. [Current State Audit](#2-current-state-audit)
3. [Target Architecture](#3-target-architecture)
4. [Business Model & Pricing](#4-business-model--pricing)
5. [Phase 1 — Autonomous Core](#5-phase-1--autonomous-core-weeks-1-4)
6. [Phase 2 — Marketing Engine](#6-phase-2--marketing-engine-weeks-5-8)
7. [Phase 3 — Intelligence & Rankings](#7-phase-3--intelligence--rankings-weeks-9-12)
8. [Phase 4 — Customer Experience](#8-phase-4--customer-experience-weeks-13-16)
9. [Phase 5 — Production Hardening](#9-phase-5--production-hardening-weeks-17-20)
10. [Agent Specification Sheet](#10-agent-specification-sheet)
11. [Database Schema](#11-database-schema)
12. [API Specification](#12-api-specification)
13. [Security & Compliance](#13-security--compliance)
14. [Infrastructure](#14-infrastructure)
15. [Testing Strategy](#15-testing-strategy)
16. [Risk Register](#16-risk-register)
17. [Timeline & Milestones](#17-timeline--milestones)
18. [Success Metrics](#18-success-metrics)
19. [Open Decisions](#19-open-decisions)

---

# 1. EXECUTIVE SUMMARY

## Vision
WalkIn Engine ek fully autonomous SaaS platform hai jisme local business owners apne Google Business Profile ko connect karte hain, aur AI — paise kamane wale har action — apne aap perform kar deta hai. Client ko 30 minutes ka kaam nahi karna padta.

## Problem We Solve
- **92% small businesses** apna GBP properly manage nahi karte (time, knowledge dono kam)
- **Average business owner** 2-3 hours/week spend karta hai GBP pe — hum AI se 0 kara dete hain
- **Agency fees:** ₹10,000–50,000/month for manual management
- **WalkIn Engine:** ₹999–7,499/month, fully automated, 24/7

## What Makes It Olympian
| Dimension | Current | Olympian |
|---|---|---|
| Execution | Task-based, reactive | Strategy-driven, proactive |
| Content | Generic AI output | Brand-voice, psychology-driven |
| Intelligence | No memory, no learning | Business brain, per-client model |
| Autonomy | 30% (needs human input) | 95% (approve only) |
| Results | Inconsistent | Guaranteed ranking improvement |

## Key Deliverables
- Autonomous GBP optimization engine
- 27+ specialized AI agents with real LLM integration
- Multi-tenant SaaS with billing, quotas, isolation
- Client dashboard with live metrics
- Agency white-label platform
- Production-ready security, monitoring, scaling

---

# 2. CURRENT STATE AUDIT

## What Exists (Working Code)

### Infrastructure
| Component | Status | Notes |
|---|---|---|
| NestJS API | ✅ Running | Port 3001, ts-node dev |
| PostgreSQL | ✅ Running | Port 5432, Prisma ORM |
| Redis + BullMQ | ✅ Running | Port 6379, task queue |
| Next.js Web | ✅ Built | Client dashboard |
| Multi-tenant auth | ✅ Working | JWT, tenant isolation |

### AI Engine
| Component | Status | Notes |
|---|---|---|
| LLM Provider | ✅ Working | OpenAI gpt-4o, DeepSeek invalid |
| 27 Agent Registry | ✅ Working | 1 main + 6 coordinators + 20 specialists |
| Agent Executor | ✅ Working | Queue → LLM → tools → persistence |
| Tool Policy Engine | ✅ Working | Deny-by-default, approval gating |
| Billing Scaffold | ✅ Partial | Razorpay, subscriptions, metering |

### GBP Integration
| Component | Status | Notes |
|---|---|---|
| OAuth Connection | ✅ Working | Token refresh HTTP 200 |
| Profile Read | ✅ Working | HTTP 200, real data |
| Reviews Read | ✅ Working | v4 endpoint, 23 reviews live |
| Reviews Write | ❌ Broken | Wrong host (v1 → 404) |
| Posts Write | ❌ Broken | Wrong host (v1 → 404) |
| Profile Update | ❌ No handler | Tool exists, no execution |
| GBP Audit | ✅ Partial | Profile + health + website |

### SEO Tools
| Component | Status | Notes |
|---|---|---|
| Website Audit | ✅ Working | Real fetch, scoring, persistence |
| Keyword CRUD | ✅ Working | Create/list/validate |
| Rank Tracking | ❌ Gated | DataForSEO entitlement needed |
| Local Rank | ⚠️ Honest | Browser disabled, API_ERROR |
| Citation Builder | ❌ Missing | No implementation |
| Competitor Intel | ⚠️ Stub | web_search returns empty |

### Other
| Component | Status | Notes |
|---|---|---|
| Approval Lifecycle | ✅ Working | PENDING→APPROVED→EXECUTED→VERIFIED |
| Plan Gate | ✅ Working | Blocks expired/cancelled plans |
| Quota + Spend Cap | ✅ Working | Daily limits enforced |
| Web Search | ❌ Empty | DuckDuckGo returns nothing |
| Report Generator | ❌ Missing | 25 reports, all PENDING |
| Skills System | ❌ Labels only | Never loaded/executed |
| Business Memory | ❌ Unused | 0 reads/writes |
| Audit Logging | ❌ Minimal | Only approval events |
| Token Encryption | ❌ Missing | Google tokens plaintext |

## Test Coverage
- **104 unit/integration tests passing** (baseline: 91)
- 18 test suites
- Coverage gaps: GBP writes, web search, reports, skills, memory, coordinator delegation

---

# 3. TARGET ARCHITECTURE

## System Overview

```
┌─────────────────────────────────────────────────────────────────────┐
│                        WALKIN ENGINE PLATFORM                        │
├─────────────────────────────────────────────────────────────────────┤
│                                                                      │
│  ┌──────────────┐    ┌──────────────┐    ┌──────────────┐         │
│  │   Web App    │    │   API Server │    │  AI Engine   │         │
│  │   (Next.js)  │◄──►│   (NestJS)   │◄──►│  (OpenAI)   │         │
│  └──────────────┘    └──────┬───────┘    └──────────────┘         │
│                             │                                       │
│  ┌──────────────┐    ┌──────▼───────┐    ┌──────────────┐         │
│  │   Admin      │    │   Schedulers │    │   BullMQ     │         │
│  │   Panel      │    │   (Cron)     │    │   Workers    │         │
│  └──────────────┘    └──────────────┘    └──────────────┘         │
│                                                     │               │
├─────────────────────────────────────────────────────┼───────────────┤
│                                                     │               │
│                    DATA LAYER                       │               │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────┐ │               │
│  │  PostgreSQL  │  │    Redis     │  │  Vector  │ │               │
│  │  (Primary)   │  │   (Queue)    │  │   DB     │ │               │
│  └──────────────┘  └──────────────┘  └──────────┘ │               │
│                                                     │               │
├─────────────────────────────────────────────────────┼───────────────┤
│                                                     │               │
│                  EXTERNAL INTEGRATIONS              │               │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────┐ │               │
│  │   Google     │  │   Razorpay   │  │  Serper/ │ │               │
│  │   Business   │  │   (Billing)  │  │  SerpAPI │ │               │
│  │   Profile    │  │              │  │  (SERP)  │ │               │
│  └──────────────┘  └──────────────┘  └──────────┘ │               │
│                                                     │               │
└─────────────────────────────────────────────────────────────────────┘
```

## Agent Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                        AGENT HIERARCHY                               │
├─────────────────────────────────────────────────────────────────────┤
│                                                                      │
│  ┌─────────────────────────────────────────────────────────────┐   │
│  │  WALKIN_AI (Chief Growth Officer)                           │   │
│  │  ─────────────────────────────────────────                   │   │
│  │  Orchestrates all departments. Analyzes business state,     │   │
│  │  creates strategy, delegates to coordinators.               │   │
│  │  Tools: dispatch_agent, get_analytics, generate_report      │   │
│  │  Model: gpt-4o (reasoning)                                  │   │
│  └───────┬────────────┬────────────┬────────────┬──────────────┘   │
│          │            │            │            │                    │
│  ┌───────▼──────┐ ┌───▼──────┐ ┌───▼──────┐ ┌───▼──────┐ ┌───────▼──────┐
│  │INTELLIGENCE │ │ SEO LEAD │ │REPUTATION│ │MARKETING │ │ OPERATIONS   │
│  │    LEAD     │ │          │ │   LEAD   │ │  LEAD    │ │    LEAD      │
│  │ (Coordinator│ │(Coordina │ │(Coordinat│ │(Coordinat│ │  (Coordinator│
│  │  L1)        │ │ tor L1)  │ │or L2)    │ │or L2)    │ │   L2)        │
│  └──┬──────────┘ └──┬───────┘ └──┬───────┘ └──┬───────┘ └──┬──────────┘
│     │               │            │            │            │
│  ┌──▼─────┐  ┌─────▼────┐ ┌────▼─────┐ ┌───▼──────┐ ┌───▼────────┐
│  │BUSINESS │  │LOCAL_SEO│ │REVIEW_MGT│ │CONTENT   │ │GBP_OPERA   │
│  │ AUDIT   │  │RANK_TRACK│ │CUSTOMER  │ │STRATEGY   │ │TIONS       │
│  │MARKET   │  │WEBSITE   │ │  QA      │ │GBP_POSTS  │ │LOCATION    │
│  │RESEARCH │  │   SEO    │ │ CRM_LEAD │ │CREATIVE   │ │AUTOMATION  │
│  │COMP_INTEL│ │          │ │          │ │ MEDIA     │ │            │
│  │KEYWORD  │  │          │ │          │ │           │ │            │
│  └─────────┘  └──────────┘ └──────────┘ └──────────┘ └────────────┘
│                                                                      │
│  ┌──────────────────────────────────────────────────────────────┐   │
│  │  GROWTH_LEAD (Coordinator L1)                                │   │
│  │  ──────────────────────────────────────────────                │   │
│  │  Analytics, Growth Strategy, Reporting, Conversion Optimizer  │   │
│  └──────────────────────────────────────────────────────────────┘   │
│                                                                      │
└─────────────────────────────────────────────────────────────────────┘
```

## Data Flow — Autonomous Loop

```
┌─────────────────────────────────────────────────────────────────────┐
│                      AUTONOMOUS EXECUTION LOOP                        │
├─────────────────────────────────────────────────────────────────────┤
│                                                                      │
│  ┌─────────┐    ┌──────────┐    ┌───────────┐    ┌──────────┐    │
│  │ MONITOR │───►│ ANALYZE  │───►│  DECIDE   │───►│  EXECUTE │    │
│  │ (6 hr)  │    │ (AI)     │    │  (AI)     │    │  (AI)    │    │
│  └─────────┘    └──────────┘    └───────────┘    └──────────┘    │
│       ▲                                       │                    │
│       │                                       │                    │
│       │    ┌──────────┐    ┌──────────┐      │                    │
│       └────│  REPORT  │◄───│   LEARN  │◄─────┘                    │
│             │ (client) │    │  (AI)    │                           │
│             └──────────┘    └──────────┘                           │
│                                                                      │
│  MONITOR:   GBP data, reviews, rankings, competitors                │
│  ANALYZE:   What changed? What's the opportunity?                   │
│  DECIDE:    What action to take? Priority order?                    │
│  EXECUTE:   Posts, replies, updates, citations                      │
│  LEARN:     What worked? What didn't? Update model.                 │
│  REPORT:    Client ko results dikhao                                │
│                                                                      │
│  CYCLE TIME: Every 6 hours (continuous optimization)               │
│                                                                      │
└─────────────────────────────────────────────────────────────────────┘
```

---

# 4. BUSINESS MODEL & PRICING

## Market Positioning
**Tagline:** "Connect your Google Business Profile. AI handles the rest. You get customers."

We're not selling "AI agents" — we're selling **guaranteed local visibility and customer acquisition**.

## Subscription Tiers

| Feature | Starter | Growth | Scale | Enterprise |
|---------|---------|--------|-------|------------|
| **Price (INR/mo)** | ₹999 | ₹2,499 | ₹7,499 | Custom |
| **Price (USD/mo)** | $12 | $30 | $90 | Custom |
| **Locations** | 1 | 3 | 10 | Unlimited |
| **Team Members** | 2 | 5 | 15 | Unlimited |
| **AI Tasks/day** | 50 | 200 | 1,000 | Unlimited |
| **GBP Optimization** | ✅ Basic | ✅ Full | ✅ Full + Advanced | ✅ Custom |
| **Review Management** | ✅ Auto-reply | ✅ + Solicitation | ✅ + Sentiment AI | ✅ Custom |
| **Posts** | 5/month | Unlimited | Unlimited | Unlimited |
| **Citations** | ✅ 50 | ✅ 200 | ✅ Unlimited | ✅ Unlimited |
| **Rank Tracking** | ❌ | ✅ | ✅ Geo-grid | ✅ Custom |
| **Competitor Intel** | ❌ | ✅ Basic | ✅ Advanced | ✅ Custom |
| **Reports** | Monthly | Weekly | Real-time | Custom |
| **White Label** | ❌ | ❌ | ✅ | ✅ |
| **API Access** | ❌ | ❌ | ✅ | ✅ |
| **Support** | Email | Priority | Dedicated | SLA |
| **Billing** | Monthly | Monthly | Monthly | Custom |

## Revenue Projections

### Conservative (Year 1)
```
Month 1-3:  20 clients × avg ₹1,500 = ₹30,000/mo
Month 4-6:  50 clients × avg ₹2,500 = ₹1,25,000/mo
Month 7-9:  100 clients × avg ₹3,500 = ₹3,50,000/mo
Month 10-12: 150 clients × avg ₹4,000 = ₹6,00,000/mo

Year 1 ARR: ~₹32 lakhs (~$38,000)
```

### Moderate (Year 2)
```
300 clients × avg ₹4,500 = ₹13.5 lakhs/mo
Year 2 ARR: ~₹1.6 crores (~$190,000)
```

### Aggressive (Year 3)
```
600 clients × avg ₹5,000 = ₹30 lakhs/mo
Year 3 ARR: ~₹3.6 crores (~$430,000)
```

## Customer Acquisition Strategy

```
Phase 1: Direct (Months 1-3)
  • Personal outreach to 50 local businesses
  • Free trial (14 days, no card)
  • Case studies from early adopters
  • Target: 20 paying clients

Phase 2: Content + SEO (Months 4-6)
  • "How we ranked #1 in 30 days" case studies
  • GBP optimization guides (content marketing)
  • Google Ads: "GBP management" keywords
  • Target: 50 additional clients

Phase 3: Partnerships (Months 7-12)
  • Web design agencies (white-label)
  • Marketing freelancers (resell)
  • Chamber of Commerce partnerships
  • Target: 100 additional clients

Phase 4: Scale (Year 2+)
  • Self-serve signup on website
  • App store presence
  • Referral program
  • Industry-specific packages
```

---

# 5. PHASE 1 — AUTONOMOUS CORE (Weeks 1-4)

**Goal:** AI kuch karega — client kuch nahi karna chahiye. Connect karo, AI apne aap optimize kare.

## Sprint 1.1: GBP Write Path (Week 1-2) — CRITICAL

**Priority: P0** — Bina iske kuch visible result nahi.

### Task 1.1.1: Live-Verify v4 Write Endpoints
**Owner:** Developer + SEO Manager  
**Effort:** 2 days

```
Current state:
  • Reviews: mybusinessreviews.googleapis.com/v1 → HTTP 404
  • Posts: mybusinesscontent.googleapis.com/v1 → HTTP 404
  • Profile: no execution handler

What we know from live probes:
  • v4 reviews LIST works: mybusiness.googleapis.com/v4/accounts/{a}/locations/{l}/reviews
  • v4 posts LIST works: same base, /localPosts
  • Token refresh: HTTP 200, scope: business.manage
  • v1 location READ works: mybusinessbusinessinformation.googleapis.com/v1

What we need to verify:
  ┌──────────────────────────────────────────────────┐
  │  ENDPOINT                          | VERIFY      │
  │──────────────────────────────────────────────────│
  │  PUT v4 reviews/{id}:reply         | NEEDS TEST  │
  │  POST v4/localPosts                | NEEDS TEST  │
  │  PATCH v1 locations/{id}           | NEEDS TEST  │
  │  v1 locations/batchGet             | VERIFY      │
  │  v4 locations (patch services)     | NEEDS TEST  │
  └──────────────────────────────────────────────────┘

Test procedure (one approved test write):
  1. Connect to test GBP account (owner approval obtained)
  2. Read a review → get reviewId
  3. POST reply → verify it appears in GBP
  4. POST a test post → verify it appears
  5. PATCH location with new description → verify
  6. Document exact request/response for each
```

### Task 1.1.2: Fix Write Endpoints in Code
**Owner:** Developer  
**Effort:** 3 days

```
gbp-reviews-posts.service.ts:
  reply_to_review:
    Current: v1 upsert endpoint (404)
    Fix: v4 PUT /accounts/{a}/locations/{l}/reviews/{reviewId}:reply
    Body: { "comment": "reply text" }
    Approval: requires APPROVED ActionApproval row
    Response: map v4 response shape

  publish_post:
    Current: v1 content endpoint (404)
    Fix: v4 POST /accounts/{a}/locations/{l}/localPosts
    Body: { "topicType": "STANDARD", "languageCode": "en", "summary": "post text" }
    Approval: requires APPROVED ActionApproval + B10 consent
    Response: map v4 response shape

  listReviews:
    ✅ Already fixed to v4
    Map: starRating "FIVE" → 5, reviewer.displayName, reviewReply.comment
    Aggregate: totalReviewCount, averageRating from Google

tool-executor.service.ts:
  get_reviews:
    Current: stub ("not supported")
    Fix: delegate to gbpReviews.listReviews(tenantId, businessId)
    Error paths: TOKEN_UNAVAILABLE, PERMISSION_DENIED, API_ERROR

  update_business_info:
    Current: no handler (returns error)
    Fix: PATCH v1 locations/{id} with readMask fields
    Approval: EXTERNAL_WRITE → approval + consent required
```

### Task 1.1.3: Autonomous Review Management
**Owner:** AI Engineer  
**Effort:** 4 days

```
REVIEW_MANAGEMENT agent — autonomous loop:

Scheduled checks (every 6 hours):
  1. Fetch new reviews (v4 API)
  2. Classify sentiment (positive/negative/neutral)
  3. Generate response:
     - Positive: Thank + reinforce + subtle CTA
     - Negative: Apologize + address concern + invite offline
     - Neutral: Acknowledge + add value
  4. Check approval status:
     - Has prior approval for this agent → auto-publish
     - No approval → draft saved, client notified
  5. Log action + update metrics

Response quality standards:
  • Tone: matches business type (formal for hospital, friendly for cafe)
  • Length: 2-3 sentences (not paragraphs)
  • SEO: includes business name + category naturally
  • Personal: references specific detail from review
  • NEVER: Generic copy-paste responses

Example responses:
  Positive: "Thank you so much, [name]! We're glad you enjoyed
             the [specific item]. See you again soon at [business]!"
  Negative: "We're sorry to hear about your experience, [name].
             [Specific concern] is not our standard. Please call
             us at [phone] — we'd like to make this right."

Escalation rules (escalate to client):
  • Rating ≤ 2 stars
  • Mentions: legal issue, health concern, safety
  • Review from: verified competitor
  • Multiple negative reviews in 24 hours
```

### Task 1.1.4: Autonomous Post Scheduler
**Owner:** AI Engineer  
**Effort:** 3 days

```
GBP_POSTS agent — autonomous loop:

Weekly content calendar (auto-generated every Sunday):
  • Post count: 3x per week (minimum)
  • Post types rotation:
    - 40% Educational/Tips (establishes authority)
    - 30% Offers/Promotions (drives action)
    - 20% Behind-scenes/Team (builds connection)
    - 10% Events/Updates (timely relevance)

Content generation per post:
  1. Topic selection (based on: season, trends, business type)
  2. Hook writing (first line determines 70% of engagement)
  3. Body (value + brand voice + local signal)
  4. CTA (clear, specific, urgent)
  5. Hashtags (local + category)
  6. Image suggestion (or generate via DALL-E)

Posting schedule (optimized per business):
  • Analyze GBP insights for peak hours
  • Default: Tuesday 10am, Thursday 2pm, Saturday 11am
  • Adjust based on engagement data

Example posts:
  Plumber (monsoon):
    Hook: "Monsoon mein pipe burst? Hum 45 minute mein pahunch jaate hain."
    Body: "Andheri West, Juhu, Versova — same day service. Transparent pricing."
    CTA: "Abhi call karo: +91 98765 43210"
    
  Restaurant (weekend):
    Hook: "This weekend ke liye kuch special ban raha hai..."
    Body: "New brunch menu — South Indian + Continental fusion. Family pack available."
    CTA: "Table book karo: [link]"

Approval flow:
  • LOW risk (educational tips, hours updates) → auto-publish
  • MEDIUM risk (offers, promotions) → draft + notify
  • HIGH risk (price changes, event commitments) → explicit approval
```

### Task 1.1.5: GBP Profile Auto-Optimizer
**Owner:** Developer + AI Engineer  
**Effort:** 3 days

```
Profile optimization checklist (auto-execute):

Section 1: Core Fields
  □ Business name: optimized with primary keyword
  □ Category: primary + secondary (Google allows 2)
  □ Description: 750 chars, keyword-rich, compelling
  □ Address: complete, accurate
  □ Phone: primary + additional
  □ Website: primary + deep links (menu, booking, etc.)
  □ Hours: complete (including holidays)

Section 2: Services/Products
  □ All services listed with descriptions
  □ Service keywords in descriptions
  □ Pricing transparency where applicable
  □ Service area specified

Section 3: Visual Assets
  □ Logo (required)
  □ Cover photo (optimized, 1024x562)
  □ Photos: minimum 10 (interior, exterior, team, products)
  □ Videos: minimum 1 (if applicable)
  □ Photo descriptions with keywords

Section 4: Attributes
  □ Relevant attributes selected (wheelchair, delivery, etc.)
  □ Service options (dine-in, takeout, delivery)
  □ Payment options

Auto-optimization logic:
  1. Scan current profile → gap analysis
  2. For each gap:
     - Generate optimized content (AI)
     - Compare with competitor benchmarks
     - Client notification (if change is significant)
  3. Execute changes via API
  4. Verify changes persisted
  5. Log optimization score improvement
```

### Sprint 1.1 Deliverables
```
✅ GBP write endpoints working (replies, posts, profile updates)
✅ REVIEW_MANAGEMENT agent: autonomous review monitoring + response
✅ GBP_POSTS agent: autonomous post scheduling + publishing
✅ GBP auto-optimizer: profile completeness → 100%
✅ Approval flow wired to write operations
✅ Tests: write endpoints, approval flow, agent execution
```

---

## Sprint 1.2: Web Search + Intelligence (Week 3)

**Priority: P0** — Bina search ke research agents useless hain.

### Task 1.2.1: Serper.dev Integration
**Owner:** Developer  
**Effort:** 1 day

```
Configuration:
  • API key: add to .env (SERPER_API_KEY)
  • Rate limit: 100 searches/day free, 5,000/month paid ($50)
  • Response: Google SERP results (organic, local, knowledge panel)

Implementation:
  • Replace DuckDuckGo in web_search tool
  • Parse results: titles, URLs, snippets, positions
  • Extract: local pack results, "people also ask", knowledge panels
  • Rate limit per tenant (prevent abuse)

Response format:
  {
    "query": "plumber in Andheri West",
    "results": [
      { "position": 1, "title": "...", "url": "...", "snippet": "..." },
      ...
    ],
    "localPack": [
      { "name": "Business A", "rating": 4.5, "reviews": 120, "address": "..." },
      ...
    ],
    "peopleAlsoAsk": ["question 1", "question 2"],
    "knowledgePanel": { ... }
  }
```

### Task 1.2.2: Competitor Intelligence Engine
**Owner:** AI Engineer  
**Effort:** 3 days

```
COMPETITOR_INTEL agent:

What it does:
  1. Identify competitors (from local search + GBP)
  2. Monitor their:
     - Rankings (for shared keywords)
     - Reviews (volume, sentiment, response rate)
     - Posts (frequency, content type, engagement)
     - Profile changes (new photos, services, attributes)
  3. Generate competitive analysis:
     - Strengths/weaknesses gap
     - Opportunities (what they're missing)
     - Threats (what they're doing better)

Output:
  {
    "competitors": [
      {
        "name": "Sharma Plumbing",
        "gbpUrl": "...",
        "rankings": { "plumber Andheri": 2, "emergency plumber": 1 },
        "reviews": { "count": 45, "avgRating": 4.3, "responseRate": "60%" },
        "posts": { "frequency": "1/month", "lastPost": "2 weeks ago" },
        "strengths": ["High review count", "Active posting"],
        "weaknesses": ["Slow response time", "No 24/7 badge"],
        "opportunity": "They respond in 4 hours — we respond in 1 hour"
      }
    ],
    "recommendations": [
      "Launch review campaign to close the 22-review gap",
      "Post more frequently (they're weak here)"
    ]
  }
```

### Sprint 1.2 Deliverables
```
✅ Serper.dev integrated (web_search returns real SERP data)
✅ Competitor discovery + monitoring
✅ Competitive analysis reports
✅ Tests: search integration, competitor detection
```

---

## Sprint 1.3: Skills Engine + Memory (Week 4)

**Priority: P1** — Agents ko smart banana hai.

### Task 1.3.1: Skill Execution Engine
**Owner:** Developer  
**Effort:** 3 days

```
Skill file structure:
  skills/
  ├── business-audit/
  │   ├── prompt.md          → Agent-specific instructions
  │   ├── steps.md           → Ordered execution steps
  │   └── output-schema.json → Expected output format
  ├── seo-optimization/
  │   ├── prompt.md
  │   ├── steps.md
  │   └── output-schema.json
  ├── review-management/
  │   ├── prompt.md
  │   ├── steps.md
  │   └── output-schema.json
  └── ... (one per agent)

Skill loader:
  1. On agent creation: copy skill template from skills/
  2. On agent execution:
     a. Load skill files for the agent
     b. Inject skill prompt into system message
     c. Parse steps.md → ordered tool calls
     d. After each step: validate output against schema
     e. If validation fails → retry with correction hint
     f. Final output: validate against output-schema.json

Step executor:
  • Sequential execution (step 1 → step 2 → ...)
  • Conditional branching (if X, do Y; else do Z)
  • Loop support (repeat until condition met)
  • Error recovery (if step fails, skip or retry)

Example: business-audit/steps.md
  Step 1: audit_website (fetch and analyze)
  Step 2: IF website score < 50:
              → generate_content (write improvement plan)
          ELSE:
              → get_analytics (check performance)
  Step 3: web_search (find local competitors)
  Step 4: Compile findings into structured report
```

### Task 1.3.2: Business Memory System
**Owner:** Developer + AI Engineer  
**Effort:** 3 days

```
Memory architecture:

  ┌─ Business Brain (per client) ─────────────────────┐
  │                                                    │
  │  profile_memory:                                   │
  │  {                                                 │
  │    "business_type": "hyper-local service",         │
  │    "service_area": "Andheri West, 3km",            │
  │    "primary_goal": "more phone calls",             │
  │    "customer_type": "B2C homeowners",              │
  │    "industry_keywords": ["plumber", "emergency"],  │
  │    "brand_voice": "friendly, urgent, trustworthy"  │
  │  }                                                 │
  │                                                    │
  │  performance_memory:                               │
  │  {                                                 │
  │    "what_works": {                                 │
  │      "posts": {                                    │
  │        "morning_9am": {"views": 450, "engagement":  │
  │          "12%"},                                   │
  │        "evening_6pm": {"views": 120, "engagement":  │
  │          "3%"}                                     │
  │      },                                            │
  │      "keywords": {                                 │
  │        "emergency plumber Andheri": "rank_3",      │
  │        "pipe repair Mumbai": "rank_7"              │
  │      },                                            │
  │      "review_responses": {                         │
  │        "friendly_tone": {"reply_rate": "85%"},     │
  │        "formal_tone": {"reply_rate": "42%"}        │
  │      }                                             │
  │    },                                              │
  │    "what_doesnt": {                                │
  │      "posts": {"discount_posts": "cheap_perception"},│
  │      "keywords": {"generic": "no_rank_improvement"} │
  │    },                                              │
  │    "learnings": [                                  │
  │      "Hindi+English mix → 2x more saves",         │
  │      "Photos with team → more review requests"     │
  │    ]                                               │
  │  }                                                 │
  │                                                    │
  │  action_history:                                   │
  │  [                                                 │
  │    {"date": "2026-11-15", "action": "post",        │
  │     "content": "...", "views": 450, "success": true│
  │    },                                              │
  │    ...                                             │
  │  ]                                                 │
  │                                                    │
  │  competitor_intel:                                 │
  │  {                                                 │
  │    "sharma_plumbing": {                            │
  │      "reviews": 45, "rating": 4.3,                 │
  │      "recent_changes": ["added 24/7 badge"]        │
  │    }                                               │
  │  }                                                 │
  └────────────────────────────────────────────────────┘

Memory injection (per agent run):
  1. Before LLM call, load relevant memory
  2. Inject as system context + conversation history
  3. Agent decisions informed by memory
  4. After execution, update memory with results

Memory categories:
  • profile:     Static/slow-changing (business info)
  • performance: What works/doesn't (updated after each action)
  • history:     Action log (time-series)
  • intel:       Competitor data (refreshed daily)
  • learnings:   Cross-client patterns (global knowledge)
```

### Sprint 1.3 Deliverables
```
✅ Skill files created for all 27 agents
✅ Skill loader + injector + step executor
✅ Business memory system (CRUD + injection)
✅ Memory-backed agent execution
✅ Tests: skill loading, step execution, memory persistence
```

---

# 6. PHASE 2 — MARKETING ENGINE (Weeks 5-8)

**Goal:** Fully automated content creation, review management, and citation building.

## Sprint 2.1: Citation Builder (Week 5)

### Task 2.1.1: Citation Audit Engine
**Owner:** Developer  
**Effort:** 2 days

```
Top 50 directories (India-focused):
  Tier 1 (must-have):
    • Google Business Profile (already done)
    • JustDial
    • Sulekha
    • IndiaMART (B2B)
    • Yellow Pages India

  Tier 2 (high authority):
    • Yelp
    • Foursquare
    • Bing Places
    • Apple Maps
    • Facebook Business
    • Instagram Business
    • LinkedIn Company Page
    • Twitter/X Business

  Tier 3 (niche directories):
    • Industry-specific directories
    • Local chamber of commerce
    • Review sites (Trustpilot, Glassdoor for B2B)

Audit process:
  1. For each directory:
     - Search business name + location
     - Check if listing exists
     - If exists: compare NAP (Name, Address, Phone)
     - If missing: flag for creation
  2. Generate report:
     - Existing: count + NAP consistency score
     - Missing: list with priority
     - Inconsistent: specific differences

NAP Consistency Score:
  Perfect = 100%
  Each mismatch = -10%
  Missing directory = -2%
  Target: > 95%
```

### Task 2.1.2: Auto-Citation Builder
**Owner:** Developer + AI Engineer  
**Effort:** 3 days

```
Citation creation flow:
  1. Business info collected (name, address, phone, category, hours)
  2. For each missing directory:
     a. Open registration form
     b. AI fills ALL fields from business profile
     c. Submit (or save as draft for manual submission)
  3. Track submission status
  4. Verify listing went live (check after 48h)

Auto-fill logic:
  • Field mapping: each directory has different field names
  • Category matching: map our category to theirs
  • Description generation: optimized per directory limits
  • Image selection: use existing GBP photos

Example:
  Directory: JustDial
  Fields to fill:
    "Company Name" → business.name
    "Address" → business.address
    "Phone" → business.phone
    "Category" → map("Plumbing", "JustDial Categories")
    "Description" → generate 500-char optimized description
    "Logo" → download from GBP
```

## Sprint 2.2: Content Engine (Week 6-7)

### Task 2.2.1: Brand Voice System
**Owner:** AI Engineer  
**Effort:** 3 days

```
Brand voice profiles:

  INDUSTRY TEMPLATES:
  ┌─────────────┬──────────────────────────────────────┐
  │ Industry    │ Default Voice                        │
  ├─────────────┼──────────────────────────────────────┤
  │ Plumbing    │ Urgent, trustworthy, no-nonsense    │
  │ Restaurant  │ Warm, inviting, food-obsessed       │
  │ Clinic      │ Professional, caring, authoritative │
  │ Salon       │ Friendly, trendy, personal          │
  │ Real Estate │ Professional, persuasive, local     │
  │ Fitness     │ Energetic, motivational, tough-love │
  └─────────────┴──────────────────────────────────────┘

  Per-client customization:
    • Tone: [friendly | professional | casual | urgent]
    • Formality: [formal | conversational | slang-okay]
    • Language: [English | Hindi | Hinglish | Regional]
    • Emoji: [none | minimal | expressive]
    • CTA style: [direct | soft | story-driven]

Voice consistency checker:
  • Before publishing: score against profile
  • Deviation > 30% → flag for review
  • Learn from client edits → adjust profile
```

### Task 2.2.2: Multi-Modal Content Generation
**Owner:** AI Engineer  
**Effort:** 3 days

```
Content types the AI generates:

  1. GBP Posts (text + image):
     • Offers: "Weekend special — 20% off"
     • Events: "Live music this Friday"
     • Updates: "New menu launched"
     • Tips: "5 signs your water heater needs replacement"
     • Behind-scenes: "Meet our team"

  2. Review Responses (text):
     • Positive: Thank + reinforce + invite back
     • Negative: Apologize + address + invite offline
     • Neutral: Acknowledge + add info

  3. Profile Content:
     • Business description (SEO optimized)
     • Service descriptions
     • Product descriptions
     • Attribute tags

  4. Website SEO Content:
     • Meta titles + descriptions
     • Landing page copy
     • Blog post ideas + drafts

  5. Social Media (linked to GBP):
     • Instagram captions
     • Facebook posts
     • Twitter updates

Image generation:
  • DALL-E 3 for GBP posts (when budget allows)
  • Prompt: industry-specific, brand-aligned
  • Approval required before publish
```

## Sprint 2.3: Client Onboarding 2.0 (Week 8)

### Task 2.3.1: AI-Powered Onboarding Flow
**Owner:** Developer + AI Engineer  
**Effort:** 3 days

```
Step 1: Client fills basic form (30 seconds)
  ┌──────────────────────────────────────────────────┐
  │  Business Name: [Raju's Plumbing]               │
  │  Industry:       [Plumbing ▼]                    │
  │  Address:        [Andheri West, Mumbai]          │
  │  Phone:          [+91 98765 43210]              │
  │  Website:        [rajusplumbing.com]             │
  │                                                 │
  │  [Connect Google Business]  [Skip]              │
  │                                                 │
  │              [Continue →]                       │
  └──────────────────────────────────────────────────┘

Step 2: AI Analysis (5 seconds, animated)
  🤖 Analyzing your business...
  ✓ Industry: Plumbing
  ✓ Service area: Andheri West (~3km)
  ✓ GBP: Connected
  ✓ Website: Analyzed
  ✓ Competitors: 8 identified

Step 3: Strategy Proposal (client confirms)
  ┌──────────────────────────────────────────────────┐
  │  📊 Your Business Profile                        │
  │  Type: Hyper-local service                       │
  │  Area: Andheri West, Mumbai (~3km)               │
  │  Goal: More phone calls                          │
  │                                                  │
  │  🤖 AI Strategy                                  │
  │  ✓ Optimize GBP (keywords, photos, services)    │
  │  ✓ Auto-respond to reviews (within 1 hour)      │
  │  ✓ Weekly posts (tips, offers)                  │
  │  ✓ Build 50+ citations                          │
  │  ✓ Track local rankings                         │
  │                                                  │
  │  [Edit]  [Launch 🚀]                             │
  └──────────────────────────────────────────────────┘

Step 4: First Actions (automatic, ~5 minutes)
  • GBP profile audit (what's missing)
  • Competitor snapshot (who's around)
  • First post published (announcement)
  • Client notified: "We're live! Here's what we did."
```

---

# 7. PHASE 3 — INTELLIGENCE & RANKINGS (Weeks 9-12)

**Goal:** Data-driven ranking improvements, competitor intelligence, predictive optimization.

## Sprint 3.1: Rank Tracking (Week 9)

### Task 3.1.1: DataForSEO Integration
**Owner:** Developer  
**Effort:** 3 days

```
Current state:
  • Account: active, has balance
  • Entitlement: needs paid test call to confirm

Integration:
  1. Keyword rank check (organic + local pack)
  2. Geo-grid rank tracking (multiple locations)
  3. Competitor rank comparison
  4. Historical rank tracking (trends)

Endpoints to use:
  • /v3/keywords_data/google/track_search/live (organic ranks)
  • /v3/keywords_data/google/locations (geo-grid)
  • /v3/keywords_data/google/competitors

Output:
  {
    "keyword": "plumber in Andheri West",
    "rank": 3,
    "previousRank": 7,
    "change": +4,
    "searchVolume": 1200,
    "competition": "medium",
    "localPack": true,
    "url": "https://g.page/...",
    "checkedAt": "2026-11-18T10:00:00Z"
  }
```

## Sprint 3.2: Competitor Intelligence (Week 10)

### Task 3.2.1: Automated Competitor Tracking
**Owner:** AI Engineer  
**Effort:** 3 days

```
Daily automated checks:
  1. SERP monitoring (who ranks for our keywords)
  2. GBP changes (new posts, photos, reviews)
  3. Review sentiment trends
  4. Post frequency analysis
  5. New competitor detection

Weekly competitive report:
  • Ranking comparison table
  • Review velocity comparison
  • Content activity comparison
  • Gap analysis (what they have, we don't)
  • Opportunity identification
```

## Sprint 3.3: AI Recommendations Engine (Week 11-12)

### Task 3.3.1: Data-Driven Recommendations
**Owner:** AI Engineer  
**Effort:** 4 days

```
Recommendation types:

  1. RANKING OPPORTUNITY:
     "Your competitor ranks #2 for 'emergency plumber Mumbai'.
      You're #8. Adding '24/7' to your description could help."

  2. REVIEW OPPORTUNITY:
     "You have 23 reviews, competitor has 45.
      We'll launch a review solicitation campaign."

  3. CONTENT OPPORTUNITY:
     "'Monsoon plumbing tips' is trending in Mumbai.
      Publish a post this week."

  4. PROFILE GAP:
     "You're missing 3 services that competitors list.
      Add: 'Water Tank Cleaning', 'Bathroom Fitting', 'Pipe Installation'"

  5. TIMING OPPORTUNITY:
     "Your posts get 3x more views on Friday mornings.
      We've adjusted your schedule."

Priority scoring:
  Impact: 1-10 (how much it could move the needle)
  Effort: 1-10 (how hard to implement)
  Urgency: 1-10 (time-sensitive?)
  Score = (Impact × 2 + Urgency) / Effort

Auto-execute: Score > 7 AND Effort < 4
Client approval: Score 4-7
Monitor only: Score < 4
```

---

# 8. PHASE 4 — CUSTOMER EXPERIENCE (Weeks 13-16)

**Goal:** Client ko world-class dashboard + reports dikhein.

## Sprint 4.1: Dashboard Redesign (Week 13-14)

### Design Spec
```
┌──────────────────────────────────────────────────────────────────┐
│  WalkIn Engine                                    Raju's Plumbing │
│  ─────────────────────────────────────────────────────────────── │
│                                                                  │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐          │
│  │  GBP Score   │  │  Rankings    │  │  Reviews     │          │
│  │              │  │              │  │              │          │
│  │     72/100   │  │   #3 ↑ 4     │  │    47  +8    │          │
│  │   ⬆ +27     │  │  local pack  │  │   avg 5.0 ⭐  │          │
│  └──────────────┘  └──────────────┘  └──────────────┘          │
│                                                                  │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │  📈 Ranking Trend (30 days)                              │  │
│  │                                                          │  │
│  │  #1 ┤                                         ╭──╮       │  │
│  │     │                                      ╭──╯  ╰──╮    │  │
│  │  #5 ┤──╮                                 ╭─╯        ╰─╮   │  │
│  │     │  ╰──╮   ╭╮                     ╭──╯            ╰── │  │
│  │  #10┤────╰───╮││  ╭╮              ╭──╯                 │  │
│  │     │        ╰╯ ╰──╰──╮        ╭─╯                   │  │
│  │     └──────────────────╰───────╯                      │  │
│  │       Week 1    Week 2   Week 3   Week 4               │  │
│  └──────────────────────────────────────────────────────────┘  │
│                                                                  │
│  ┌────────────────────┐  ┌────────────────────┐               │
│  │  Recent Actions    │  │  Upcoming           │               │
│  │  ─────────────────  │  │  ─────────────────  │               │
│  │  ✅ Reply to review │  │  📅 Post: Monsoon   │               │
│  │     "Great service" │  │     tips (Tue 9am)  │               │
│  │  ✅ Published post  │  │  📅 Citation:       │               │
│  │     "Weekend offer" │  │     JustDial fix    │               │
│  │  ⚠️ New review      │  │  📅 Rank check      │               │
│  │     (needs reply)   │  │     (daily)         │               │
│  └────────────────────┘  └────────────────────┘               │
│                                                                  │
│  [Dashboard] [Rankings] [Reviews] [Posts] [Citations] [Reports] │
└──────────────────────────────────────────────────────────────────┘
```

## Sprint 4.2: Report Generator (Week 15)

### Monthly Client Report
```
┌─────────────────────────────────────────────────────┐
│  Raju's Plumbing — November 2026 Report             │
├─────────────────────────────────────────────────────┤
│                                                      │
│  📊 EXECUTIVE SUMMARY                               │
│  ─────────────────────                              │
│  Your GBP went from invisible to #3 in the local    │
│  pack for "emergency plumber Andheri". Here's what  │
│  we did and what's coming next.                      │
│                                                      │
│  🏆 KEY ACHIEVEMENTS                                │
│  • Ranking: #8 → #3 (+5 positions)                  │
│  • Reviews: 23 → 47 (+24 reviews, +104%)            │
│  • Profile Score: 45/100 → 92/100                   │
│  • Calls: 8/week → 18/week (+125%)                  │
│  • Posts: 12 published, 2,340 total views            │
│                                                      │
│  📈 RANKINGS                                         │
│  • "emergency plumber Andheri": #3 (was #8)         │
│  • "plumber near me": #2 (was #12)                  │
│  • "pipe repair Mumbai": #7 (was #15)               │
│                                                      │
│  ⭐ REVIEWS                                          │
│  • 24 new reviews (22 five-star, 2 four-star)       │
│  • Response rate: 100% (all replied within 1 hour)  │
│  • Average rating: 4.8 → 5.0                        │
│                                                      │
│  📝 POSTS                                           │
│  • 12 posts published                               │
│  • Top performer: "Monsoon tips" (680 views)         │
│  • Average engagement: 8.2%                         │
│                                                      │
│  🏢 CITATIONS                                        │
│  • 50 citations created/verified                     │
│  • NAP consistency: 94% → 98%                       │
│                                                      │
│  🎯 NEXT MONTH'S PLAN                               │
│  • Target: #1 in local pack                         │
│  • +20 more reviews (review solicitation campaign)   │
│  • Expand to adjacent area (Juhu)                    │
│  • 3 new citations on high-authority sites           │
│                                                      │
│  💰 ROI ESTIMATE                                     │
│  • Estimated new customers: +10/month               │
│  • Estimated revenue impact: ₹50,000+/month         │
│  • Your investment: ₹999/month                      │
│  • ROI: 50x                                          │
│                                                      │
└─────────────────────────────────────────────────────┘
```

---

# 9. PHASE 5 — PRODUCTION HARDENING (Weeks 17-20)

## Sprint 5.1: Security (Week 17)
```
✅ Encrypt Google OAuth tokens (AES-256-GCM)
✅ Encrypt Razorpay API keys
✅ Encrypt all third-party credentials
✅ Audit logging for every action
✅ Rate limiting per tenant (API + AI)
✅ IP allowlisting for admin
✅ PII redaction in logs
✅ GDPR-ready data deletion
✅ SOC2 audit trail
```

## Sprint 5.2: Reliability (Week 18)
```
✅ BullMQ upgrade (from Bull v3)
✅ Redis clustering (high availability)
✅ Database connection pooling
✅ Circuit breakers (external APIs)
✅ Graceful degradation (if Google API down)
✅ Automated backups (daily)
✅ Disaster recovery plan
✅ Health checks + monitoring
✅ Error tracking (Sentry)
✅ Uptime monitoring (UptimeRobot / Pingdom)
```

## Sprint 5.3: Scale (Week 19-20)
```
✅ Database read replicas
✅ CDN for static assets
✅ Queue scaling (multiple workers)
✅ Lazy loading + pagination
✅ Response caching (Redis)
✅ Background job optimization
✅ Cost monitoring + alerts
✅ Auto-scaling configuration
```

---

# 10. AGENT SPECIFICATION SHEET

## Complete Agent Roster (27 Agents)

### Main Agent

| Agent | Code | Level | Tools | Model | Responsibility |
|---|---|---|---|---|---|
| Chief Growth Officer | WALKIN_AI | L2 | dispatch_agent, get_analytics, generate_report | gpt-4o | Top-level orchestrator. Analyzes overall business health, creates strategy, delegates to coordinators, synthesizes results. |

### Department Coordinators (6)

| Agent | Code | Level | Department | Tools | Responsibility |
|---|---|---|---|---|---|
| Intelligence Lead | INTELLIGENCE_LEAD | L1 | Intelligence | web_search, analyze_keywords | Coordinates business audit, market research, competitor intel, keyword research |
| SEO Lead | SEO_LEAD | L1 | SEO | web_search, track_rankings | Coordinates local SEO, rank tracking, website SEO |
| Reputation Lead | REPUTATION_LEAD | L2 | Reputation | get_reviews, reply_to_review | Coordinates review management, customer Q&A, CRM |
| Marketing Lead | MARKETING_LEAD | L2 | Marketing | generate_content, publish_post, generate_image | Coordinates content strategy, GBP posts, creative media |
| Operations Lead | OPERATIONS_LEAD | L2 | Operations | get_business_info, update_business_info | Coordinates GBP operations, location management, automation |
| Growth Lead | GROWTH_LEAD | L1 | Growth | get_analytics, generate_report | Coordinates analytics, growth strategy, reporting, conversion optimization |

### Specialist Agents (20)

| # | Agent | Code | Level | Department | Tools | Responsibility |
|---|---|---|---|---|---|---|
| 1 | Business Audit | BUSINESS_AUDIT | L0 | Intelligence | web_search, audit_website | Full business profile audit. Completeness, SEO, gaps. |
| 2 | Market Research | MARKET_RESEARCH | L1 | Intelligence | web_search | Local market trends, customer behavior, demand analysis |
| 3 | Competitor Intel | COMPETITOR_INTEL | L0 | Intelligence | web_search | Competitor identification, tracking, gap analysis |
| 4 | Keyword Research | KEYWORD_RESEARCH | L1 | Intelligence | analyze_keywords, web_search | Keyword discovery, volume, difficulty, opportunity |
| 5 | Local SEO | LOCAL_SEO | L2 | SEO | get_reviews, audit_website | Local pack optimization, NAP, citations, proximity |
| 6 | Rank Tracking | RANK_TRACKING | L0 | SEO | track_rankings | Daily rank checks, geo-grid, trend tracking |
| 7 | Website SEO | WEBSITE_SEO | L0 | SEO | audit_website, web_search | On-page SEO, technical SEO, speed, schema |
| 8 | Review Management | REVIEW_MANAGEMENT | L2 | Reputation | get_reviews, reply_to_review | Review monitoring, auto-response, escalation |
| 9 | Customer Q&A | CUSTOMER_QA | L2 | Reputation | get_reviews, send_notification | Answer customer questions, FAQ management |
| 10 | CRM Lead | CRM_LEAD | L1 | Reputation | create_lead, send_notification | Lead capture, follow-up sequences, customer journey |
| 11 | Content Strategy | CONTENT_STRATEGY | L1 | Marketing | web_search, generate_content | Content calendar, topic planning, SEO content |
| 12 | GBP Posts | GBP_POSTS | L2 | Marketing | publish_post, get_business_info | Post creation, scheduling, performance tracking |
| 13 | Creative Media | CREATIVE_MEDIA | L2 | Marketing | generate_content, generate_image | Image generation, video scripts, visual content |
| 14 | GBP Operations | GBP_OPERATIONS | L2 | Operations | get_business_info, update_business_info | Profile updates, service management, settings |
| 15 | Location Management | LOCATION_MANAGEMENT | L2 | Operations | get_business_info, update_business_info | Multi-location management, service areas |
| 16 | Automation | AUTOMATION | L2 | Operations | send_notification, get_analytics | Workflow automation, triggers, scheduled actions |
| 17 | Analytics | ANALYTICS | L0 | Growth | get_analytics, generate_report | Performance metrics, KPI tracking, insights |
| 18 | Growth Strategy | GROWTH_STRATEGY | L1 | Growth | web_search, get_analytics | Strategic recommendations, growth planning |
| 19 | Reporting | REPORTING | L0 | Growth | get_analytics, generate_report | Report generation, client communication |
| 20 | Conversion Optimization | CONVERSION_OPTIMIZATION | L1 | Growth | audit_website, get_analytics | CRO, call-to-action optimization, landing page |

### Permission Levels

| Level | Name | Capability |
|---|---|---|
| L0_READ | Read | Read-only tools. No mutations. Can observe, report, suggest. |
| L1_GENERATE | Generate | Read + generate content. No external writes. Can create leads, content, delegate. |
| L2_EXECUTE | Execute | Full capability. Read + generate + external writes. Needs approval for external writes. |
| L3_RESTRICTED | Restricted | Reserved for admin. Not assigned to any agent. |

### Tool Risk Classification

| Tool | Risk | Requires Approval | Requires Consent |
|---|---|---|---|
| web_search | READ | No | No |
| get_business_info | READ | No | No |
| get_analytics | READ | No | No |
| generate_report | READ | No | No |
| get_reviews | READ | No | No |
| audit_website | READ | No | No |
| analyze_keywords | READ | No | No |
| track_rankings | READ | No | No |
| generate_content | GENERATE | No | No |
| generate_image | GENERATE | No | No |
| create_lead | GENERATE | No | No |
| update_crm | GENERATE | No | No |
| send_notification | GENERATE | No | No |
| dispatch_agent | GENERATE | No | No |
| publish_post | EXTERNAL_WRITE | Yes | Yes (B10) |
| reply_to_review | EXTERNAL_WRITE | Yes | Yes (B10) |
| update_business_info | EXTERNAL_WRITE | Yes | Yes (B10) |

---

# 11. DATABASE SCHEMA

## Complete Prisma Schema

```prisma
// ─── TENANT & USER ────────────────────────────────────────────

model Tenant {
  id            String    @id @default(cuid())
  name          String
  slug          String    @unique
  email         String
  plan          String    @default("FREE_TRIAL")
  status        String    @default("TRIAL")
  limits        Json      // maxAgents, maxTasks, maxBusinesses, etc.
  settings      Json      // notifications, timezone, preferences
  metadata      Json?
  createdAt     DateTime  @default(now())
  updatedAt     DateTime  @updatedAt

  users         User[]
  businesses    Business[]
  agents        Agent[]
  tasks         Task[]
  integrations  Integration[]
  events        Event[]
  actionLogs    ActionLog[]
  reports       Report[]
  usageRecords  UsageRecord[]
  notifications Notification[]
  subscription  Subscription?

  @@map("tenants")
}

model User {
  id           String    @id @default(cuid())
  email        String
  password     String
  firstName    String
  lastName     String
  role         String    // TENANT_ADMIN, BUSINESS_ADMIN, SUPER_ADMIN
  tenantId     String
  tenant       Tenant    @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  isActive     Boolean   @default(true)
  lastLoginAt  DateTime?
  createdAt    DateTime  @default(now())
  updatedAt    DateTime  @updatedAt

  actionLogs   ActionLog[]
  notifications Notification[]

  @@map("users")
}

// ─── BUSINESS ──────────────────────────────────────────────────

model Business {
  id              String    @id @default(cuid())
  tenantId        String
  tenant          Tenant    @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  name            String
  slug            String
  description     String?
  industry        String
  category        String?
  phone           String?
  email           String?
  website         String?
  address         String?
  city            String?
  state           String?
  country         String?
  postalCode      String?
  latitude        Float?
  longitude       Float?
  timezone        String    @default("UTC")
  currency        String    @default("INR")
  logoUrl         String?
  coverImageUrl   String?
  businessHours   Json?
  services        Json?
  attributes      Json?
  
  // GBP connection
  gbpAccountName  String?
  gbpLocationId   String?
  gbpConnectedAt  DateTime?
  gbpSyncEnabled  Boolean   @default(false)
  gbpLastSyncAt   DateTime?
  
  // AI Profile
  businessType    String?   // hyper-local, city-wide, national, online-only
  serviceArea     String?
  primaryGoal     String?   // more_calls, more_visits, more_reviews
  customerType    String?   // B2C, B2B, both
  brandVoice      Json?     // tone, formality, language, emoji_style
  
  // Status
  status          String    @default("ACTIVE")
  metadata        Json?
  businessMemory  Json?     // DEPRECATED: use BusinessMemory table
  createdAt       DateTime  @default(now())
  updatedAt       DateTime  @updatedAt

  locations       Location[]
  integrations    Integration[]
  agents          Agent[]
  tasks           Task[]
  workflows       Workflow[]
  events          Event[]
  businessMemoryRecords BusinessMemory[]
  reviews         Review[]
  posts           Post[]
  keywords        Keyword[]
  rankingSnapshots RankingSnapshot[]
  competitors     Competitor[]
  crmLeads        CrmLead[]
  actionApprovals ActionApproval[]
  actionLogs      ActionLog[]
  reports         Report[]
  usageRecords    UsageRecord[]
  notifications   Notification[]
  profileAudits   ProfileAudit[]
  websiteAudits   WebsiteAudit[]
  healthScores    HealthScore[]
  recommendations Recommendation[]
  syncJobs        SyncJob[]
  geoGridPoints   GeoGridPoint[]

  @@unique([tenantId, slug])
  @@map("businesses")
}

// ─── LOCATIONS (multi-location businesses) ─────────────────────

model Location {
  id          String    @id @default(cuid())
  tenantId    String
  businessId  String
  business    Business  @relation(fields: [businessId], references: [id], onDelete: Cascade)
  name        String
  address     String?
  phone       String?
  hours       Json?
  latitude    Float?
  longitude   Float?
  isPrimary   Boolean   @default(false)
  status      String    @default("ACTIVE")
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt

  @@map("locations")
}

// ─── SUBSCRIPTION & BILLING ────────────────────────────────────

model Subscription {
  id                 String    @id @default(cuid())
  tenantId           String    @unique
  planId             String
  planName           String
  status             String    @default("TRIALING")
  currentPeriodStart DateTime
  currentPeriodEnd   DateTime
  trialStart         DateTime?
  trialEnd           DateTime?
  cancelAtPeriodEnd  Boolean   @default(false)
  razorpaySubId      String?
  metadata           Json?
  createdAt          DateTime  @default(now())
  updatedAt          DateTime  @updatedAt

  @@map("subscriptions")
}

model UsageRecord {
  id           String    @id @default(cuid())
  tenantId     String
  businessId   String?
  recordType   String    // AI_EXECUTION, RANK_CHECK, MESSAGING, INVOICE, REFUND, PAST_DUE_CHARGE
  resourceType String    // TASK, AGENT, API, BILLING
  resourceId   String?
  amount       Float     // tokens, count, or currency amount
  unit         String?   // tokens, calls, INR, USD
  cost         Float     // estimated USD cost
  metadata     Json?
  recordedAt   DateTime  @default(now())
  createdAt    DateTime  @default(now())

  @@map("usage_records")
}

// ─── AGENTS ────────────────────────────────────────────────────

model Agent {
  id              String    @id @default(cuid())
  tenantId        String
  businessId      String?
  departmentId    String?
  code            String    // WALKIN_AI, BUSINESS_AUDIT, etc.
  name            String
  description     String?
  systemPrompt    String?
  role            String?
  responsibilities String[]
  inputSchema     Json?     @default("{}")
  outputSchema    Json?     @default("{}")
  permissionLevel String    @default("L0_READ")
  status          String    @default("IDLE")
  isActive        Boolean   @default(true)
  lastExecutedAt  DateTime?
  metadata        Json?
  skills          Json?     @default("[]")
  createdAt       DateTime  @default(now())
  updatedAt       DateTime  @updatedAt

  tasks           Task[]
  agentTools      AgentTool[]
  agentSkills     AgentSkill[]
  actionApprovals ActionApproval[]
  actionLogs      ActionLog[]

  @@unique([tenantId, code, businessId])
  @@map("agents")
}

model AgentTool {
  id          String   @id @default(cuid())
  agentId     String
  name        String
  description String?
  provider    String
  config      Json?    @default("{}")
  permissions Json?    @default("[]")
  isActive    Boolean  @default(true)
  createdAt   DateTime @default(now())

  @@map("agent_tools")
  @@index([agentId])
}

model AgentSkill {
  id          String   @id @default(cuid())
  agentId     String
  name        String
  description String?
  parameters  Json?    @default("{}")
  isActive    Boolean  @default(true)
  createdAt   DateTime @default(now())

  @@map("agent_skills")
  @@index([agentId])
}

// ─── TASKS ─────────────────────────────────────────────────────

model Task {
  id              String    @id @default(cuid())
  tenantId        String
  businessId      String?
  agentId         String
  departmentId    String?
  type            String    // orchestrated, autopilot_run, manual, validation
  title           String
  description     String?
  input           Json?
  output          Json?
  result          Json?
  status          String    @default("QUEUED") // QUEUED, RUNNING, COMPLETED, FAILED, CANCELLED
  priority        String    @default("MEDIUM")
  timeoutMs       Int       @default(120000)
  maxRetries      Int       @default(3)
  retryCount      Int       @default(0)
  error           String?
  parentTaskId    String?
  startedAt       DateTime?
  completedAt     DateTime?
  createdAt       DateTime  @default(now())
  updatedAt       DateTime  @updatedAt

  executions      AgentExecution[]
  agent           Agent     @relation(fields: [agentId], references: [id])

  @@map("tasks")
  @@index([tenantId, status, createdAt])
}

model AgentExecution {
  id          String    @id @default(cuid())
  taskId      String
  agentId     String
  input       Json
  output      Json?
  status      String    @default("PENDING") // PENDING, RUNNING, COMPLETED, FAILED
  error       String?
  startedAt   DateTime?
  completedAt DateTime?
  durationMs  Int?
  tokensUsed  Int?
  cost        Float?
  model       String?
  provider    String?
  retryCount  Int       @default(0)
  metadata    Json?     @default("{}")
  createdAt   DateTime  @default(now())

  task        Task      @relation(fields: [taskId], references: [id], onDelete: Cascade)
  agent       Agent     @relation(fields: [agentId], references: [id])

  @@map("agent_executions")
}

// ─── APPROVALS ─────────────────────────────────────────────────

model ActionApproval {
  id              String    @id @default(cuid())
  tenantId        String
  businessId      String?
  agentId         String
  agentName       String?
  actionType      String    // publish_post, reply_to_review, update_business_info
  actionData      Json?
  status          String    @default("PENDING") // PENDING, APPROVED, REJECTED, EXECUTED, VERIFIED
  riskLevel       String?
  requestedBy     String?
  approvedBy      String?
  approvedAt      DateTime?
  executedAt      DateTime?
  verificationResult Json?
  metadata        Json?
  createdAt       DateTime  @default(now())
  updatedAt       DateTime  @updatedAt

  agent           Agent     @relation(fields: [agentId], references: [id])
  actionLogs      ActionLog[]

  @@map("action_approvals")
  @@index([tenantId, status, createdAt])
}

model ActionLog {
  id                String    @id @default(cuid())
  tenantId          String
  businessId        String?
  actionType        String
  actionData        Json?
  agentId           String?
  agentName         String?
  department        String?
  result            Json?
  status            String    // SUCCESS, FAILED, BLOCKED
  externalResponse  Json?
  verified          Boolean   @default(false)
  verificationResult Json?
  durationMs        Int?
  error             String?
  createdAt         DateTime  @default(now())

  @@map("action_logs")
  @@index([tenantId, createdAt])
}

// ─── BUSINESS MEMORY ──────────────────────────────────────────

model BusinessMemory {
  id          String    @id @default(cuid())
  tenantId    String
  businessId  String
  category    String    // profile, performance, history, intel, learnings
  key         String
  value       Json
  confidence  Float     @default(1.0)
  source      String    // agent, manual, system
  expiresAt   DateTime?
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt

  @@unique([businessId, category, key])
  @@map("business_memory")
  @@index([businessId, category])
}

// ─── GBP DATA ──────────────────────────────────────────────────

model Review {
  id          String    @id @default(cuid())
  tenantId    String
  businessId  String
  externalId  String    @unique
  authorName  String?
  rating      Int?
  text        String?
  publishedAt DateTime?
  response    String?
  respondedAt DateTime?
  aiReplyDraft String?
  sentiment   String?   // positive, negative, neutral
  isEscalated Boolean  @default(false)
  metadata    Json?
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt

  @@map("reviews")
  @@index([businessId, publishedAt])
}

model Post {
  id          String    @id @default(cuid())
  tenantId    String
  businessId  String
  externalId  String?
  topicType   String    // STANDARD, EVENT, OFFER, UPDATE, PRODUCT
  text        String?
  mediaUrls   String[]
  status      String    @default("DRAFT") // DRAFT, SCHEDULED, PUBLISHED, FAILED
  scheduledAt DateTime?
  publishedAt DateTime?
  views       Int       @default(0)
  clicks      Int       @default(0)
  calls       Int       @default(0)
  metadata    Json?
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt

  @@map("posts")
  @@index([businessId, status, scheduledAt])
}

// ─── SEO DATA ──────────────────────────────────────────────────

model Keyword {
  id              String    @id @default(cuid())
  tenantId        String
  businessId      String
  term            String
  category        String?
  searchVolume    Int?
  difficulty      Int?
  cpc             Float?
  intent          String?   // informational, navigational, transactional, local
  targetPosition  Int?
  isTracked       Boolean   @default(true)
  currentPosition Int?
  previousPosition Int?
  change          Int?
  metadata        Json?
  createdAt       DateTime  @default(now())
  updatedAt       DateTime  @updatedAt

  rankingSnapshots RankingSnapshot[]

  @@unique([businessId, term])
  @@map("keywords")
}

model RankingSnapshot {
  id           String    @id @default(cuid())
  tenantId     String
  businessId   String
  keywordId    String?
  locationId   String?
  competitorId String?
  status       String    // OBSERVED, NOT_FOUND, API_ERROR
  position     Int?
  previousPosition Int?
  change       Int?
  checkDepth   Int       @default(20)
  matchedName  String?
  matchedUrl   String?
  searchQuery  String?
  provider     String?
  metadata     Json?
  checkedAt    DateTime  @default(now())
  createdAt    DateTime  @default(now())

  keyword      Keyword?  @relation(fields: [keywordId], references: [id])

  @@map("ranking_snapshots")
  @@index([businessId, checkedAt])
}

model Competitor {
  id          String    @id @default(cuid())
  tenantId    String
  businessId  String
  name        String
  gbpUrl      String?
  category    String?
  website     String?
  phone       String?
  address     String?
  rating      Float?
  reviewCount Int?
  metadata    Json?
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt

  @@unique([businessId, name])
  @@map("competitors")
}

// ─── AUDIT DATA ────────────────────────────────────────────────

model ProfileAudit {
  id                String    @id @default(cuid())
  tenantId          String
  businessId        String
  completionScore   Float?
  totalFields       Int?
  completedFields   Int?
  missingFields     String[]
  fieldDetails      Json?
  error             String?
  metadata          Json?
  createdAt         DateTime  @default(now())

  @@map("profile_audits")
}

model WebsiteAudit {
  id              String    @id @default(cuid())
  tenantId        String
  businessId      String
  url             String
  reachable       Boolean
  https           Boolean
  titleOk         Boolean
  descriptionOk   Boolean
  h1Count         Int
  h1Ok            Boolean
  ogTags          String[]
  viewportOk      Boolean
  images          Int
  imagesMissingAlt Int
  score           Float?
  technicalScore  Float?
  onPageScore     Float?
  performanceScore Float?
  issues          Json?
  recommendations Json?
  raw             Json?
  createdAt       DateTime  @default(now())

  @@map("website_audits")
  @@index([businessId, createdAt])
}

model HealthScore {
  id            String    @id @default(cuid())
  tenantId      String
  businessId    String
  overallScore  Float?
  status        String    // HEALTHY, NEEDS_ATTENTION, CRITICAL, INSUFFICIENT_DATA
  breakdown     Json?
  factors       Json?
  recommendations Json[]
  metadata      Json?
  createdAt     DateTime  @default(now())

  @@map("health_scores")
  @@index([businessId, createdAt])
}

model Recommendation {
  id            String    @id @default(cuid())
  tenantId      String
  businessId    String
  category      String    // ranking, reviews, profile, content, citations
  priority      String    // high, medium, low
  title         String
  description   String
  action        String?   // what to do
  impact        Int?      // 1-10
  effort        Int?      // 1-10
  status        String    @default("PENDING") // PENDING, APPROVED, EXECUTED, DISMISSED
  approvedBy    String?
  executedAt    DateTime?
  metadata      Json?
  createdAt     DateTime  @default(now())
  updatedAt     DateTime  @updatedAt

  @@map("recommendations")
  @@index([businessId, status, priority])
}

// ─── INTEGRATIONS ──────────────────────────────────────────────

model Integration {
  id           String    @id @default(cuid())
  tenantId     String
  businessId   String?
  provider     String    // GOOGLE_BUSINESS_PROFILE, RAZORPAY, SERPER, etc.
  status       String    @default("NOT_ENABLED")
  credentials  Json
  config       Json?     @default("{}")
  connectedAt  DateTime?
  lastSyncAt   DateTime?
  error        String?
  metadata     Json?
  createdAt    DateTime  @default(now())
  updatedAt    DateTime  @updatedAt

  @@map("integrations")
  @@index([tenantId, provider])
}

model OAuthCredential {
  id           String    @id @default(cuid())
  tenantId     String
  provider     String
  accessToken  String
  refreshToken String
  expiresAt    DateTime?
  scope        String?
  metadata     Json?
  createdAt    DateTime  @default(now())
  updatedAt    DateTime  @updatedAt

  @@map("oauth_credentials")
  @@index([tenantId, provider])
}

// ─── REPORTS ───────────────────────────────────────────────────

model Report {
  id          String    @id @default(cuid())
  tenantId    String
  businessId  String
  type        String    // PERFORMANCE, RANKING, REVIEW, COMPETITOR, MONTHLY
  name        String
  description String?
  parameters  Json?     @default("{}")
  format      String    @default("PDF")
  status      String    @default("PENDING") // PENDING, GENERATING, COMPLETED, FAILED
  data        Json?
  fileUrl     String?
  scheduled   Boolean   @default(false)
  scheduledAt DateTime?
  generatedAt DateTime?
  metadata    Json?
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt

  @@map("reports")
  @@index([businessId, type, createdAt])
}

// ─── CRM ───────────────────────────────────────────────────────

model CrmLead {
  id          String    @id @default(cuid())
  tenantId    String
  businessId  String?
  name        String?
  email       String?
  phone       String?
  source      String?
  status      String    @default("NEW")
  notes       String?
  tags        String[]
  customFields Json?
  metadata    Json?
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt

  @@map("crm_leads")
  @@index([businessId, status])
}

// ─── NOTIFICATIONS ─────────────────────────────────────────────

model Notification {
  id        String    @id @default(cuid())
  tenantId  String
  userId    String?
  businessId String?
  type      String
  title     String
  message   String
  channel   String    // IN_APP, EMAIL, SMS, WHATSAPP
  read      Boolean   @default(false)
  metadata  Json?
  createdAt DateTime  @default(now())

  @@map("notifications")
  @@index([tenantId, read, createdAt])
}

// ─── EVENTS ────────────────────────────────────────────────────

model Event {
  id          String    @id @default(cuid())
  tenantId    String
  businessId  String?
  type        String
  payload     Json?
  source      String?
  metadata    Json?
  createdAt   DateTime  @default(now())

  @@map("events")
  @@index([tenantId, type, createdAt])
}

// ─── WORKFLOWS ────────────────────────────────────────────────

model Workflow {
  id          String    @id @default(cuid())
  tenantId    String
  businessId  String?
  name        String
  description String?
  trigger     Json      // event-based or schedule-based
  steps       Json      // ordered execution steps
  isActive    Boolean   @default(true)
  metadata    Json?
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt

  runs        WorkflowRun[]

  @@map("workflows")
}

model WorkflowRun {
  id          String    @id @default(cuid())
  workflowId  String
  workflow    Workflow  @relation(fields: [workflowId], references: [id])
  status      String    // RUNNING, COMPLETED, FAILED
  input       Json?
  output      Json?
  error       String?
  startedAt   DateTime?
  completedAt DateTime?
  createdAt   DateTime  @default(now())

  @@map("workflow_runs")
}

// ─── SYNC & GRID ──────────────────────────────────────────────

model SyncJob {
  id          String    @id @default(cuid())
  tenantId    String
  businessId  String?
  type        String    // GBP_SYNC, REVIEWS_SYNC, RANK_SYNC
  status      String    @default("PENDING")
  startedAt   DateTime?
  completedAt DateTime?
  recordsSync Int?
  error       String?
  metadata    Json?
  createdAt   DateTime  @default(now())

  @@map("sync_jobs")
}

model GeoGridPoint {
  id          String    @id @default(cuid())
  tenantId    String
  businessId  String
  keywordId   String?
  latitude    Float
  longitude   Float
  radius      Float?
  status      String    // PENDING, OBSERVED, NOT_FOUND, ERROR
  position    Int?
  matchedName String?
  matchedUrl  String?
  error       String?
  metadata    Json?
  checkedAt   DateTime  @default(now())
  createdAt   DateTime  @default(now())

  @@map("geo_grid_points")
  @@index([businessId, checkedAt])
}

// ─── DEPARTMENTS ───────────────────────────────────────────────

model Department {
  id          String    @id @default(cuid())
  tenantId    String
  code        String    // INTELLIGENCE, SEO, REPUTATION, MARKETING, OPERATIONS, GROWTH
  name        String
  coordinator String?   // agent code
  isActive    Boolean   @default(true)
  metadata    Json?
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt

  @@unique([tenantId, code])
  @@map("departments")
}
```

---

# 12. API SPECIFICATION

## Core Endpoints (Production-Ready)

```
Base URL: /api/v1
Auth: Bearer JWT (tenant-scoped)
Rate Limit: 60 req/min/IP

┌──────────────────────────────────────────────────────────────────┐
│  AUTH                                                           │
│  POST   /auth/register        Client signup                       │
│  POST   /auth/login           Client login                        │
│  POST   /auth/refresh         Token refresh                       │
│  GET    /auth/me              Current user                        │
│  POST   /auth/logout          Session kill                        │
└──────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────┐
│  BUSINESS                                                        │
│  GET    /businesses           List tenant's businesses            │
│  POST   /businesses           Create new business                 │
│  GET    /businesses/:id       Get business details                │
│  PUT    /businesses/:id       Update business                     │
│  DELETE /businesses/:id       Delete business + cascade           │
│  GET    /businesses/:id/stats Business stats + AI insights        │
└──────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────┐
│  AGENTS                                                          │
│  GET    /agents               List agents with tool grants        │
│  GET    /agents/:id           Agent detail + execution history    │
│  POST   /agents/:id/execute   Execute agent (manual trigger)     │
│  POST   /agents/:id/activate  Activate agent                      │
│  POST   /agents/:id/deactivate Deactivate agent                   │
│  GET    /agents/:id/stats     Agent performance metrics           │
│  POST   /agents/initialize    Seed default agents for tenant      │
└──────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────┐
│  TASKS                                                           │
│  GET    /tasks                List tasks (paginated)              │
│  GET    /tasks/:id            Task detail + executions            │
│  POST   /tasks                Create task (enqueue)               │
│  POST   /tasks/:id/execute    Execute task (enqueue, gated)      │
│  POST   /tasks/:id/retry      Retry failed task                   │
│  DELETE /tasks/:id            Cancel task                         │
│  GET    /tasks/:id/results    Task results + tool calls           │
│  DELETE /tasks/running/cancel-all Cancel all running             │
└──────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────┐
│  GBP                                                            │
│  GET    /gbp-audit/location   GBP profile read (live)            │
│  POST   /gbp-audit/profile/:id Profile audit                     │
│  POST   /gbp-audit/website/:id Website audit + persist           │
│  GET    /gbp-audit/website/:id Read latest website audit         │
│  POST   /gbp-audit/health-score/:id Compute health score         │
│  GET    /gbp-audit/health-score/:id/latest Latest health score   │
│  POST   /gbp-audit/recommendations/:id Generate recommendations  │
│  GET    /gbp-audit/recommendations/:id List recommendations      │
│  POST   /gbp-audit/recommendations/:id/approve Approve rec      │
│  POST   /gbp-audit/recommendations/:id/reject Reject rec        │
│  GET    /gbp-reviews-posts/:id/reviews List reviews (live v4)   │
│  POST   /gbp-reviews-posts/:id/reviews/:reviewId/reply Reply    │
│  POST   /gbp-reviews-posts/:id/posts Create GBP post             │
│  GET    /gbp-intelligence/run/:id Full intelligence analysis     │
│  GET    /gbp-intelligence/:id/latest Latest analysis             │
│  GET    /gbp-intelligence/recommendations/:id AI recommendations │
└──────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────┐
│  SEO                                                            │
│  GET    /seo/keywords         List keywords                      │
│  POST   /seo/keywords         Create keyword                     │
│  GET    /seo/rankings         Ranking history                    │
│  POST   /seo/rank/check/:id   Trigger rank check                 │
│  POST   /seo/rank/check-all/:id Rank check all keywords         │
│  GET    /seo/local-rank/check/:id Local rank check              │
│  GET    /seo/rank/provider-status DataForSEO status              │
│  GET    /seo/local-rank/provider-status Browser rank status      │
│  GET    /seo/overview/:id     SEO overview per business          │
│  GET    /seo/competitors/:id  Competitor list                    │
└──────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────┐
│  APPROVALS                                                      │
│  GET    /approvals            List pending approvals             │
│  POST   /approvals            Create approval request            │
│  POST   /approvals/:id/approve Approve action                    │
│  POST   /approvals/:id/reject  Reject action                     │
│  POST   /approvals/:id/execute Execute approved action           │
│  POST   /approvals/:id/verify  Verify execution                  │
└──────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────┐
│  BILLING                                                        │
│  GET    /billing/subscription Current subscription               │
│  POST   /billing/subscription Create/update subscription        │
│  POST   /billing/subscription/cancel Cancel subscription        │
│  GET    /billing/usage         Usage + cost breakdown            │
│  GET    /billing/invoices      Invoice history                   │
│  POST   /billing/razorpay/order Create payment order             │
│  POST   /billing/razorpay/verify Verify payment                  │
│  POST   /billing/razorpay/refund Process refund                  │
│  POST   /billing/razorpay/webhook Razorpay webhook (public)      │
└──────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────┐
│  REPORTS                                                         │
│  GET    /reports              List reports                        │
│  GET    /reports/:id          Get report                          │
│  POST   /reports              Create report request               │
│  POST   /reports/generate     Generate report (async)            │
│  DELETE /reports/:id          Delete report                       │
└──────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────┐
│  AUTOPILOT                                                       │
│  GET    /autopilot/gbp-status Autopilot status per business      │
│  POST   /autopilot/gbp-cycle/:id Trigger autopilot cycle         │
│  GET    /autopilot/:id/status Cycle status                       │
└──────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────┐
│  HEALTH                                                          │
│  GET    /health               Liveness                            │
│  GET    /health/dependencies  Redis, BullMQ, DB status            │
│  GET    /health/readiness     Full readiness check                │
└──────────────────────────────────────────────────────────────────┘
```

---

# 13. SECURITY & COMPLIANCE

## Security Checklist

| Area | Current | Target | Priority |
|---|---|---|---|
| Authentication | JWT (HS256) | JWT + refresh rotation | P1 |
| Authorization | Role-based guards | Role + resource-level | P1 |
| Tenant Isolation | JWT-scoped queries | + BusinessScopeInterceptor | ✅ Done |
| Token Encryption | Plaintext in DB | AES-256-GCM encrypted | P0 |
| API Rate Limiting | 60/min global | Per-tenant quotas | P1 |
| Input Validation | class-validator | + custom business rules | P2 |
| Output Sanitization | None | PII redaction in logs | P2 |
| Audit Logging | Approval only | Every action logged | P1 |
| Secrets Management | .env file | Vault / env injection | P2 |
| HTTPS | Dev only | TLS everywhere (production) | P0 |
| CORS | Permissive | Whitelist only | P1 |
| SQL Injection | Prisma (safe) | ✅ Protected | ✅ Done |
| XSS | Next.js (safe) | ✅ Protected | ✅ Done |
| CSRF | None | Token-based | P2 |

## Compliance Requirements

```
GDPR:
  □ Right to erasure (data deletion on request)
  □ Right to portability (export all client data)
  □ Right to access (what data we store)
  □ Consent management (B10 Google policy)
  □ Data retention policy (auto-delete after X months)
  □ Privacy policy + terms of service

Google Policies:
  □ B10: Customer consent for automated GBP actions
  □ No scraping (browser-based rank checks opt-in only)
  □ Token security (encryption at rest)
  □ No data sharing with third parties

Payment (Razorpay):
  □ PCI DSS compliance (handled by Razorpay)
  □ No card data stored
  □ Webhook signature verification
  □ Refund policy
```

---

# 14. INFRASTRUCTURE

## Current Stack

| Component | Current | Plan |
|---|---|---|
| API | NestJS (ts-node dev) | NestJS (Docker, PM2) |
| Web | Next.js | Next.js (Vercel / self-hosted) |
| Database | PostgreSQL (single) | PostgreSQL (primary + read replica) |
| Cache/Queue | Redis (single) | Redis (cluster) |
| Queue | Bull v3 | BullMQ |
| LLM | OpenAI gpt-4o | GPT-4o + fine-tuned adapters |
| Search | DuckDuckGo (broken) | Serper.dev / SerpAPI |
| Payments | Razorpay (test mode) | Razorpay (live) |
| Monitoring | None | Sentry + UptimeRobot |
| Hosting | Local dev | AWS / GCP / Railway |

## Production Architecture

```
                     ┌─────────────┐
                     │   CloudFlare │  (CDN + DDoS protection)
                     └──────┬──────┘
                            │
                     ┌──────▼──────┐
                     │   Vercel    │  (Next.js web app)
                     │   / Nginx   │
                     └──────┬──────┘
                            │
              ┌─────────────┼─────────────┐
              │             │             │
       ┌──────▼──────┐ ┌───▼────┐ ┌─────▼──────┐
       │   API       │ │ Admin  │ │  Scheduler │
       │  (NestJS)   │ │ Panel  │ │  (Cron)    │
       │  PM2/3 inst │ │        │ │            │
       └──────┬──────┘ └───┬────┘ └─────┬──────┘
              │             │             │
              └─────────────┼─────────────┘
                            │
              ┌─────────────┼─────────────┐
              │             │             │
       ┌──────▼──────┐ ┌───▼────┐ ┌─────▼──────┐
       │  PostgreSQL │ │ Redis  │ │   S3       │
       │  (Primary + │ │(Cluster│ │ (Assets)   │
       │   Replica)  │ │ + Bull)│ │            │
       └─────────────┘ └───────┘ └────────────┘
                            │
              ┌─────────────┼─────────────┐
              │             │             │
       ┌──────▼──────┐ ┌───▼────┐ ┌─────▼──────┐
       │   OpenAI    │ │Serper  │ │  Razorpay  │
       │   API       │ │  API   │ │            │
       └─────────────┘ └───────┘ └────────────┘
```

## Infrastructure Costs (Monthly)

| Service | Cost (INR) | Cost (USD) |
|---|---|---|
| Vercel (Web) | ₹0–2,000 | $0–25 |
| AWS/GCP (API, 3 instances) | ₹8,000–15,000 | $100–200 |
| PostgreSQL (managed) | ₹3,000–5,000 | $40–65 |
| Redis (managed) | ₹1,500–3,000 | $20–40 |
| S3 (assets) | ₹500–1,000 | $7–13 |
| OpenAI API (~100 clients, 50 tasks/day each) | ₹15,000–30,000 | $200–400 |
| Serper.dev (5K searches/month) | ₹3,500 | $45 |
| Sentry (monitoring) | ₹1,500 | $20 |
| Domain + SSL | ₹1,000 | $13 |
| **Total** | **₹34,000–61,000** | **$445–770** |

At 100 clients @ avg ₹2,500/month = ₹2,50,000 revenue vs ₹61,000 costs = **₹1,89,000 profit/month.**

---

# 15. TESTING STRATEGY

## Test Pyramid

```
        ┌─────────────┐
        │   E2E (10%)  │  Full user journeys, live API
        │              │  tools/e2e-journey.mjs
        ├─────────────┤
        │ Integration  │  Multi-component, DB + API
        │   (30%)      │  Jest + supertest
        ├─────────────┤
        │    Unit      │  Single function/service
        │   (60%)      │  Jest (no NestJS testing module)
        └─────────────┘
```

## Test Coverage Targets

| Module | Current | Target |
|---|---|---|
| LLM Provider | 0 | 100% |
| Agent Executor | 0 | 90% |
| Tool Policy | 100% | 100% |
| Task Queue | 0 | 80% |
| Billing | 80% | 90% |
| GBP Integration | 80% | 90% |
| Onboarding | 90% | 95% |
| Auth + Isolation | 80% | 95% |
| Overall | ~35% | 85% |

## E2E Test Scenarios

```
1. Happy path: Register → Onboard → Connect GBP → AI runs → Dashboard shows results
2. Review flow: New review → AI drafts reply → Client approves → Reply posted
3. Post flow: AI schedules post → Auto-publishes → Performance tracked
4. Payment flow: Select plan → Razorpay order → Pay → Webhook → Plan activated
5. Isolation: Tenant A cannot access Tenant B's data (100+ probes)
6. Error flow: Invalid token → 401. Expired plan → CANCELLED. Quota exceeded → blocked
7. Recovery: Stale task → Reaper marks FAILED → Retry re-queues
```

---

# 16. RISK REGISTER

| Risk | Probability | Impact | Mitigation | Owner |
|---|---|---|---|---|
| OpenAI API down / rate limited | Medium | High | Fallback to DeepSeek (when key fixed), retry with backoff | Developer |
| Google API changes (v4 → v5) | Medium | High | Version-pinned URLs, monitor Google changelog, quick patch | Developer |
| Razorpay webhook failures | Low | High | Retry queue, manual reconciliation dashboard | Developer |
| Client data breach | Low | Critical | Encryption at rest, audit logs, access controls | Developer |
| LLM generates wrong content | Medium | Medium | Approval gates for external writes, content scoring | AI Engineer |
| Competitor copies model | Medium | Medium | Speed of execution, data moat, client relationships | All |
| Cost overrun (LLM API) | Medium | Medium | Hard daily spend cap, usage alerts, model routing | Developer |
| BullMQ job loss | Low | Medium | Stale-task reaper (implemented), job persistence | Developer |
| Multi-tenant data leak | Low | Critical | JWT scoping, BusinessScopeInterceptor, query filters | Developer |
| Client churn (no results) | Medium | High | Guaranteed ranking improvement SLA, transparent reporting | SEO Manager |

---

# 17. TIMELINE & MILESTONES

```
WEEK 1-2:    [████████░░] GBP Write Path Fix
             Milestone: Reviews + posts work on real GBP

WEEK 3:      [██████████] Web Search + Competitor Intel
             Milestone: Research agents return real data

WEEK 4:      [██████████] Skills Engine + Memory
             Milestone: Agents have context + execute skills

WEEK 5:      [██████████] Citation Builder
             Milestone: 50+ citations auto-built per client

WEEK 6-7:    [████████████████] Content Engine
             Milestone: AI generates brand-voice content

WEEK 8:      [██████████] Onboarding 2.0
             Milestone: Client onboard in 60 seconds

WEEK 9:      [██████████] Rank Tracking
             Milestone: Daily rank checks + geo-grid

WEEK 10:     [██████████] Competitor Intelligence
             Milestone: Automated competitor monitoring

WEEK 11-12:  [████████████████] AI Recommendations
             Milestone: Data-driven growth suggestions

WEEK 13-14:  [████████████████] Dashboard Redesign
             Milestone: World-class client dashboard

WEEK 15:     [██████████] Report Generator
             Milestone: Automated monthly reports

WEEK 16:     [██████████] White-Label + Agency
             Milestone: Agency platform ready

WEEK 17:     [██████████] Security Hardening
             Milestone: SOC2-ready audit trail

WEEK 18:     [██████████] Reliability
             Milestone: 99.9% uptime architecture

WEEK 19-20:  [████████████████] Scale
             Milestone: 1,000 client capacity

───────────────────────────────────────────────────────────────
TOTAL: 20 weeks (~5 months) to production-ready Olympian platform
```

---

# 18. SUCCESS METRICS

## Technical Metrics

| Metric | Current | Week 4 | Week 12 | Week 20 |
|---|---|---|---|---|
| Test Coverage | 35% | 60% | 75% | 85% |
| Agent Success Rate | 100% (basic) | 95%+ | 95%+ | 99%+ |
| API Latency (p95) | ~3s | <2s | <1.5s | <1s |
| Queue Processing | Working | +reaper | +retry | +priority |
| Uptime | N/A (dev) | 95% | 98% | 99.9% |

## Business Metrics

| Metric | Month 1 | Month 3 | Month 6 | Month 12 |
|---|---|---|---|---|
| Clients | 20 | 50 | 150 | 300 |
| Revenue (INR/mo) | 30K | 1.25L | 6L | 13.5L |
| GBP Rankings Improved | 15 | 40 | 120 | 250 |
| Reviews Managed | 200 | 800 | 3,000 | 8,000 |
| Posts Published | 100 | 500 | 2,000 | 5,000 |
| Client Retention | 80% | 85% | 90% | 92% |
| Avg. Rank Improvement | +3 | +5 | +8 | +10 |

## AI Quality Metrics

| Metric | Target |
|---|---|
| Content human-indistinguishable | 90%+ |
| Client strategy approval rate | 85%+ (no edits needed) |
| False positive actions | <1% |
| Client override rate | <5% (AI is right) |
| Review response relevance | 95%+ (client doesn't edit) |
| Post engagement rate | 5%+ (views → clicks/calls) |
| Ranking improvement in 90 days | #1-3 for target keywords |

---

# 19. OPEN DECISIONS

| # | Decision | Options | Urgency | Owner |
|---|---|---|---|---|
| 1 | Onboarding: paid plan limits on free trial? | A) Follow selected plan B) All trial gets FREE_TRIAL limits | P0 | Product |
| 2 | `USAGE_COST_PER_1M_TOKENS` value | Set to gpt-4o blended rate (~$5) | P0 | Developer |
| 3 | Web search provider | A) Serper.dev B) SerpApi C) Tavily | P0 | Developer |
| 4 | Vector DB for memory | A) Pinecone B) Qdrant (self-hosted) C) PGVector | P1 | Architect |
| 5 | Hosting provider | A) AWS B) GCP C) Railway D) DigitalOcean | P1 | DevOps |
| 6 | White-label branding | WalkIn Engine vs client brand | P2 | Product |
| 7 | Image generation | DALL-E 3 (paid) vs skip for now | P2 | Product |
| 8 | Fine-tuning approach | Per-client LoRA vs shared model + prompting | P2 | AI Engineer |
| 9 | Notification channels | In-app only vs +email vs +SMS | P1 | Product |
| 10 | Citation builder scope | India-only vs global directories | P2 | SEO Manager |

---

## Approval Required Before Start

| Item | Approval Needed From | Status |
|---|---|---|
| OD-01: Trial entitlements decision | Product owner (you) | ⏳ Pending |
| OD-02: Cost rate config | Developer | ⏳ Pending |
| Live GBP write test | You (owner approval on test GBP) | ⏳ Pending |
| Serper/SerpAPI key | Developer (budget approval) | ⏳ Pending |
| Phase 1 priority order | You | ⏳ Pending |

---

*Document prepared by: Senior GBP SEO Manager + Lead Developer*  
*Date: 2026-11-18*  
*Next review: After Phase 1 completion*

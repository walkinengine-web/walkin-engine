import { Injectable, Inject, Logger, BadRequestException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import axios from 'axios';
import { ToolResult } from '@walkin/shared';
import { PrismaService } from '../database/prisma.service';
import { CitationsService } from '../citations/citations.service';
import { GbpReportService } from '../gbpreport/gbp-report.service';
import { WebsiteAuditService } from '../gbpreport/website-audit.service';
import { LocalRankService } from '../seo/rank/local-rank.service';
import { OrchestratorService } from '../orchestrator/orchestrator.service';
import {
  CrmProvider,
  NotificationProvider,
  MockCrmProvider,
  MockNotificationProvider,
} from '../integrations/crm-notification-providers';
import { ToolPolicyService, PolicySnapshot, RISK_CLASS } from './tool-policy.service';
import { ApprovalService } from '../approvals/approval.service';
import { UsageService } from '../usage/usage.service';
import { LLMProviderService } from '../llm/llm-provider.service';
import { GbpReviewsPostsService } from '../integrations/gbp-reviews-posts.service';
import { CredentialCipher } from '../common/crypto/credential-cipher.service';
import { BusinessMemoryService } from '../memory/business-memory.service';
import { WebSearchService } from '../websearch/web-search.service';
import { AuditService } from '../audit/audit.service';
import { ReviewCampaignService } from '../review-growth/review-campaign.service';
import { ReviewInsightsService } from '../review-growth/review-insights.service';
import { ReviewKeywordsService } from '../review-growth/review-keywords.service';
import { ReviewWritingService } from '../review-growth/review-writing.service';

@Injectable()
export class ToolExecutor {
  private readonly logger = new Logger(ToolExecutor.name);
  private readonly openaiClient: OpenAI;
  private readonly googleApiKey: string;
  // Live, verified GBP v1 hosts. Reviews + posts have no public API in the
  // enabled GBP family, so those tools report "not supported" instead of 404-ing.
  private readonly gbpBizInfoBase = 'https://mybusinessbusinessinformation.googleapis.com/v1';
  private readonly gbpPerfBase = 'https://businessprofileperformance.googleapis.com/v1';
  private readonly gbpTokenUrl = 'https://oauth2.googleapis.com/token';

  constructor(
    private readonly configService: ConfigService,
    private readonly gbpReportService: GbpReportService,
    private readonly websiteAuditService: WebsiteAuditService,
    private readonly localRank: LocalRankService,
    private readonly orchestratorService: OrchestratorService,
    @Inject(MockCrmProvider) private readonly crmProvider: CrmProvider,
    @Inject(MockNotificationProvider) private readonly notificationProvider: NotificationProvider,
    private readonly toolPolicy: ToolPolicyService,
    private readonly approvals: ApprovalService,
    private readonly usageService: UsageService,
    private readonly llm: LLMProviderService,
    private readonly gbpReviews: GbpReviewsPostsService,
    private readonly cipher: CredentialCipher,
    private readonly memory: BusinessMemoryService,
    private readonly webSearch: WebSearchService,
    private readonly audit: AuditService,
    // §3 — REVIEW_SYNC / CITATION_BUILDER handlers.
    private readonly prisma: PrismaService,
    private readonly citations: CitationsService,
    // GBP Review Growth Engine — campaign analytics + insights + keywords +
    // AI reply drafting (all local; publishing stays the approval-gated
    // `reply_to_review` / `publish_post`, never these).
    private readonly reviewCampaigns: ReviewCampaignService,
    private readonly reviewInsights: ReviewInsightsService,
    private readonly reviewKeywords: ReviewKeywordsService,
    private readonly reviewWriting: ReviewWritingService,
  ) {
    const openaiKey = this.configService.get('OPENAI_API_KEY', '');
    this.openaiClient = new OpenAI({ apiKey: openaiKey });

    this.googleApiKey = this.configService.get('GOOGLE_API_KEY', '');
  }

  private static readonly WEB_SEARCH_DAILY_LIMIT = 100;

  private async checkWebSearchRateLimit(tenantId: string): Promise<{ allowed: boolean; remaining: number }> {
    if (!this.prisma?.client) return { allowed: true, remaining: 100 };
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    try {
      const current = await this.prisma.client.usageRecord.count({
        where: {
          tenantId,
          recordType: 'EXTERNAL_API_CALL',
          resourceType: 'WEB_SEARCH',
          recordedAt: { gte: today },
        },
      });
      const used = Number(current);
      const remaining = Math.max(0, ToolExecutor.WEB_SEARCH_DAILY_LIMIT - used);
      return { allowed: used < ToolExecutor.WEB_SEARCH_DAILY_LIMIT, remaining };
    } catch {
      return { allowed: true, remaining: 100 };
    }
  }

  /** P0.3 — stored integration credentials may be encrypted; decrypt in place
   *  (idempotent + legacy-safe) so every handler below works on plaintext. */
  private decryptIntegrations(
    integrations: Array<{ provider: string; credentials: Record<string, unknown>; config: Record<string, unknown> }>,
  ) {
    return integrations.map((i) => ({ ...i, credentials: this.cipher.decryptCredentials(i.credentials) }));
  }

  async execute(
    name: string,
    args: Record<string, unknown>,
    context: { tenantId: string; businessId?: string; taskId?: string; agentId?: string; integrations: Array<{ provider: string; credentials: Record<string, unknown>; config: Record<string, unknown> }> },
  ): Promise<ToolResult> {
    const callId = this.generateCallId();

    // P0.3 — decrypt any encrypted OAuth secrets in the supplied integrations
    // (idempotent + legacy-safe), so the handlers below work on plaintext.
    context.integrations = this.decryptIntegrations(context.integrations || []);

    // Runtime permission enforcement — deny by default. Runs BEFORE any
    // side-effecting handler so an unauthorized/escalated/approval-less call
    // never reaches external or mutation code.
    const snapshot = await this.toolPolicy.buildSnapshot(
      context.tenantId,
      context.agentId ?? '',
      context.businessId,
    );
    const decision = this.toolPolicy.evaluate(snapshot, name);
    if (!decision.allowed) {
      this.logger.warn(`ToolPolicy DENY '${name}' for agent ${context.agentId ?? '(none)'}: ${decision.reason}`);
      return { callId, name, success: false, output: null, error: `PERMISSION_DENIED: ${decision.reason}` };
    }

    try {
      this.logger.log(`Executing tool: ${name} with args: ${JSON.stringify(args).slice(0, 200)}`);

      let output: unknown;

      if (name === 'web_search' || name === 'search') {
        output = await this.executeWebSearch(args.query as string, context.tenantId, context.businessId);
      } else if (name === 'get_reviews') {
        // Live GBP v4 review read (verified 2026-11-18), tenant/business scoped.
        if (!context.businessId) throw new BadRequestException('get_reviews needs a business context');
        output = await this.gbpReviews.listReviews(context.tenantId, context.businessId, { pageSize: Number(args.pageSize) || 20 });
      } else if (name === 'reply_to_review') {
        output = await this.executeReplyToReview(context.integrations, args, context.tenantId, context.businessId);
      } else if (name === 'update_business_info') {
        output = await this.executeUpdateBusinessInfo(context.integrations, args, context.tenantId, context.businessId);
      } else if (name === 'get_business_info') {
        output = await this.executeGetBusinessInfo(context.integrations, args);
      } else if (name === 'publish_post') {
        output = await this.executePublishPost(context.integrations, args, context.tenantId, context.businessId);
      } else if (name === 'track_rankings') {
        output = await this.executeRankCheck(context, args);
      } else if (name === 'analyze_keywords') {
        output = await this.executeSeoTool(name, args, context.integrations);
      } else if (name === 'audit_website') {
        output = await this.executeAuditWebsite(args, context.integrations);
      } else if (name === 'get_analytics' || name === 'generate_report') {
        output = await this.executeAnalytics(context.integrations, args, context.tenantId, context.businessId);
      } else if (name === 'create_lead' || name === 'update_crm') {
        output = await this.executeCrm(name, args, context);
      } else if (name === 'generate_content' || name === 'generate_image') {
        output = await this.executeContentGeneration(name, args);
      } else if (name === 'send_notification' || name === 'send_whatsapp') {
        output = await this.executeCommunication(name, args, context);
      } else if (name === 'dispatch_agent') {
        output = await this.executeDispatch(args, context);
      } else if (name === 'collect_results') {
        output = await this.orchestratorService.collectResults({
          tenantId: context.tenantId,
          businessId: context.businessId,
          taskId: context.taskId as string,
        });
      } else if (name === 'sync_reviews') {
        // §3 REVIEW_SYNC — persist the live reviews (upsert by externalId,
        // + classified sentiment) into the Review store the reply pipeline
        // reads. Local write only; publishing a reply is the separate,
        // approval-gated `reply_to_review`.
        if (!context.businessId) throw new BadRequestException('sync_reviews needs a business context');
        output = await this.gbpReviews.syncReviews(context.tenantId, context.businessId, {});
      } else if (name === 'citation_audit') {
        // §3 CITATION_BUILDER — run the NAP citation audit on this business.
        // GATED-honest: with no live citation source configured it seeds
        // PLANNED baselines and reports gated:true, consistencyScore null —
        // never fabricated listing data.
        if (!context.businessId) throw new BadRequestException('citation_audit needs a business context');
        const biz = await this.prisma.client.business.findFirst({
          where: { tenantId: context.tenantId, id: context.businessId },
          select: { id: true, name: true, phone: true, address: true, city: true, state: true, country: true, businessType: true },
        });
        if (!biz) throw new NotFoundException('Business not found for this tenant');
        output = await this.citations.audit(context.tenantId, biz);
      } else if (name === 'review_campaign_analyze') {
        // Review Growth — READ: the business's QR campaigns + (optionally) one
        // campaign's analytics. Honest funnel: scans ≠ clicks ≠ published
        // reviews; an empty business returns an empty list, never invented
        // numbers.
        if (!context.businessId) throw new BadRequestException('review_campaign_analyze needs a business context');
        const campaigns = await this.reviewCampaigns.list(context.tenantId, context.businessId);
        const withAnalytics = campaigns.length
          ? await Promise.all(campaigns.map((c: any) => this.reviewCampaigns.analytics(context.tenantId, c.id, '30d')))
          : [];
        output = { campaignCount: campaigns.length, campaigns, analytics: withAnalytics };
      } else if (name === 'review_insights_run') {
        // Review Growth — GENERATE: the idempotent weekly review-intel upsert
        // (one ReviewInsight per business+ISO-week; a re-run refreshes, it
        // never duplicates). Counts come from the synced Google store + the
        // deterministic classifier; the LLM summary stays null when no
        // provider key is configured (honest, not invented).
        if (!context.businessId) throw new BadRequestException('review_insights_run needs a business context');
        output = await this.reviewInsights.runForBusiness(context.tenantId, context.businessId);
      } else if (name === 'keyword_opportunities') {
        // Review Growth — GENERATE: deterministic tiered local-SEO keyword
        // sets from the customer-provided profile, persisted as PENDING
        // recommendations (owner approves → tracked keywords; rank data
        // stays provider-gated). Optional LLM refinement (useLlm) may polish
        // phrasings only — never keyword-in-reviews instructions.
        if (!context.businessId) throw new BadRequestException('keyword_opportunities needs a business context');
        output = await this.reviewKeywords.generateAndPersist(context.tenantId, context.businessId, {
          useLlm: Boolean(args.useLlm),
        });
      } else if (name === 'review_reply_draft') {
        // Review Growth — GENERATE: AI-drafted reply persisted ONLY to
        // Review.aiReplyDraft (local). Publishing is the separate,
        // approval-gated `reply_to_review` — this never touches Google.
        // No provider key → ok:false, draft stays null (honest no-op).
        if (!context.businessId) throw new BadRequestException('review_reply_draft needs a business context');
        const reviewId = String(args.reviewId ?? '').trim();
        if (!reviewId) throw new BadRequestException('review_reply_draft needs a reviewId');
        const review = await this.prisma.client.review.findFirst({
          where: { externalId: reviewId, tenantId: context.tenantId, businessId: context.businessId, platform: 'GOOGLE' },
        });
        if (!review) throw new NotFoundException('Review not found for this business');
        const biz = await this.prisma.client.business.findFirst({
          where: { id: context.businessId, tenantId: context.tenantId },
          select: { name: true },
        });
        const res = await this.reviewWriting.draftReviewReply(review.text ?? '', review.rating ?? null, biz?.name ?? 'the business', context.tenantId);
        if (res.ok && res.draft) {
          await this.prisma.client.review.update({
            where: { id: review.id },
            data: { aiReplyDraft: res.draft, aiReplyApproved: false },
          });
        }
        output = { reviewId: review.externalId, ...res };
      } else {
        throw new BadRequestException(`Tool '${name}' has no execution handler in this release — nothing was changed.`);
      }

      // A successful external write consumes its approval (no re-use): the
      // row moves APPROVED → EXECUTED so the next identical call needs a
      // fresh approval.
      if (decision.riskClass === RISK_CLASS.EXTERNAL_WRITE) {
        await this.approvals
          .consume(context.tenantId, context.agentId ?? '', context.businessId ?? '', name)
          .catch((e) => this.logger.warn(`Approval consume failed for '${name}': ${e.message}`));
      }

      // P1.10 — audit the tool call (tenant-scoped, redacted). External writes
      // are logged as EXTERNAL_WRITE so the approval-gated actions are traceable.
      this.audit
        .record({
          tenantId: context.tenantId,
          type: decision.riskClass === RISK_CLASS.EXTERNAL_WRITE ? 'AUDIT:EXTERNAL_WRITE' : 'AUDIT:TOOL_CALL',
          source: 'tool-executor',
          businessId: context.businessId ?? null,
          payload: {
            agentId: context.agentId ?? null,
            taskId: context.taskId ?? null,
            tool: name,
            riskClass: decision.riskClass,
            args,
            success: true,
            output: output && typeof output === 'object' ? Object.keys(output as object) : undefined,
          },
        })
        .catch(() => undefined);

      return { callId, name, success: true, output };
    } catch (error: any) {
      this.logger.error(`Tool execution failed [${name}]: ${error.message}`);
      this.audit
        .record({
          tenantId: context.tenantId,
          type: 'AUDIT:TOOL_CALL',
          source: 'tool-executor',
          businessId: context.businessId ?? null,
          payload: { agentId: context.agentId ?? null, tool: name, args, success: false, error: error.message },
        })
        .catch(() => undefined);
      return { callId, name, success: false, output: null, error: error.message };
    }
  }

  private async executeWebSearch(query: string, tenantId?: string, businessId?: string): Promise<unknown> {
    // P1.8 — run a real web search through the provider layer. Gated honestly:
    // when no configured provider can answer, the status is GATED and the notes
    // say exactly that — the caller (agent/report) must not fill the gap.

    // Rate-limit: 100 searches/day per tenant on the free tier.
    if (tenantId) {
      const rateLimit = await this.checkWebSearchRateLimit(tenantId);
      if (!rateLimit.allowed) {
        this.logger.warn(`WebSearch rate limit exceeded for tenant ${tenantId}`);
        return {
          tool: 'web_search',
          query,
          provider: 'none',
          status: 'GATED',
          configured: false,
          results: [],
          notes: [`Daily web-search limit reached (${ToolExecutor.WEB_SEARCH_DAILY_LIMIT}/day). Upgrade your plan for more searches.`],
          error: 'RATE_LIMIT_EXCEEDED',
          fetchedAt: new Date().toISOString(),
          actionIfGated: 'Do not invent competitors, market data or sources. State that web research is not available for this task.',
        };
      }
    }

    const r = await this.webSearch.search(query, { count: 8 });

    // Record usage for rate-limit tracking (fire-and-forget).
    if (tenantId && r.status !== 'API_ERROR') {
      await this.usageService
        .record('EXTERNAL_API_CALL', tenantId, {
          businessId,
          resourceType: 'WEB_SEARCH',
          amount: 1,
          cost: 0,
          metadata: { provider: r.provider, status: r.status, query: query.slice(0, 200) },
        })
        .catch(() => undefined);
    }

    // Persist VERIFIED web research only when real source URLs came back —
    // never a GATED/NO_RESULTS result. This is what feeds report generation.
    if (r.status === 'OK' && r.results.some((x) => x.url) && businessId && tenantId) {
      this.memory
        .record({
          tenantId,
          businessId,
          category: 'web_research',
          key: `query:${query}`,
          value: {
            provider: r.provider,
            query,
            results: r.results.filter((x) => x.url).map((x) => ({ title: x.title, url: x.url, snippet: x.snippet })),
            fetchedAt: r.fetchedAt,
          },
          source: 'VERIFIED_API',
          ttlDays: 14,
        })
        .catch(() => undefined);
    }

    return {
      tool: 'web_search',
      query,
      provider: r.provider,
      status: r.status,
      configured: r.configured,
      results: r.results,
      notes: r.notes,
      error: r.error,
      fetchedAt: r.fetchedAt,
      // Explicit honesty contract for the agent: a GATED/NO_RESULTS result is
      // NOT data to be substituted by model knowledge.
      actionIfGated:
        r.status === 'OK'
          ? 'Cite the source URL(s) for any fact you use from the results above.'
          : 'Do not invent competitors, market data or sources. State that web research is not available for this task and what would enable it.',
    };
  }

  /**
   * Get a usable Google access token from the stored credentials. The access
   * token expires in ~1h, so refresh it from the refresh_token when possible.
   */
  private async resolveGbpToken(credentials: Record<string, unknown>): Promise<string | null> {
    const c = credentials as any;
    const refreshToken = c.refreshToken;
    const clientId = this.configService.get('GOOGLE_CLIENT_ID', '');
    const clientSecret = this.configService.get('GOOGLE_CLIENT_SECRET', '');

    if (refreshToken && clientId && clientSecret) {
      try {
        const res = await axios.post(
          this.gbpTokenUrl,
          new URLSearchParams({
            grant_type: 'refresh_token',
            client_id: clientId,
            client_secret: clientSecret,
            refresh_token: refreshToken,
          }).toString(),
          { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, timeout: 15000 },
        );
        if (res.data?.access_token) return res.data.access_token;
      } catch (e: any) {
        this.logger.warn(`GBP token refresh failed: ${e.message} — using stored token`);
      }
    }
    return c.accessToken ?? null;
  }

  private gbpIds(credentials: Record<string, unknown>): { accountId: string; locationId: string } {
    const c = credentials as any;
    return {
      accountId: String(c.accountId || c.account_name || ''),
      locationId: String(c.locationId || c.location_name || ''),
    };
  }

  /** Pull live Google performance metrics (30-day) for the connected location. */
  private async fetchGbpPerformance(
    credentials: Record<string, unknown>,
  ): Promise<Record<string, unknown> | null> {
    const { locationId } = this.gbpIds(credentials);
    if (!locationId) return null;

    const token = await this.resolveGbpToken(credentials);
    if (!token) return null;

    const days = 30;
    const end = new Date();
    const start = new Date(end.getTime() - (days - 1) * 86400000);
    const pad = (n: number) => String(n).padStart(2, '0');
    const range =
      `dailyRange.startDate.year=${start.getFullYear()}&dailyRange.startDate.month=${start.getMonth() + 1}&dailyRange.startDate.day=${start.getDate()}` +
      `&dailyRange.endDate.year=${end.getFullYear()}&dailyRange.endDate.month=${end.getMonth() + 1}&dailyRange.endDate.day=${end.getDate()}`;

    const metrics = [
      'BUSINESS_IMPRESSIONS_DESKTOP_SEARCH',
      'BUSINESS_IMPRESSIONS_MOBILE_SEARCH',
      'BUSINESS_IMPRESSIONS_DESKTOP_MAPS',
      'BUSINESS_IMPRESSIONS_MOBILE_MAPS',
      'CALL_CLICKS',
      'WEBSITE_CLICKS',
      'MESSAGING_CLICKS',
      'BUSINESS_DIRECTION_REQUESTS',
    ];
    const q = metrics.map((m) => `dailyMetrics=${m}`).join('&');

    try {
      const res = await axios.get(
        `${this.gbpPerfBase}/locations/${locationId}:fetchMultiDailyMetricsTimeSeries?${q}&${range}`,
        { headers: { Authorization: `Bearer ${token}` }, timeout: 20000 },
      );

      const seriesList: any[] = res.data?.multiDailyMetricTimeSeries ?? [];
      const byMetric: Record<string, Array<{ date: string; value: number }>> = {};
      for (const page of seriesList) {
        for (const entry of page.dailyMetricTimeSeries ?? []) {
          byMetric[entry.dailyMetric] = (entry.timeSeries?.datedValues ?? [])
            .filter((dv: any) => dv.value != null)
            .map((dv: any) => ({
              date: `${dv.date.year}-${pad(dv.date.month)}-${pad(dv.date.day)}`,
              value: parseInt(dv.value, 10) || 0,
            }));
        }
      }

      const sum = (arr?: Array<{ value: number }>) => (arr ?? []).reduce((a, b) => a + b.value, 0);
      const totals = {
        searchImpressions: sum(byMetric.BUSINESS_IMPRESSIONS_DESKTOP_SEARCH) + sum(byMetric.BUSINESS_IMPRESSIONS_MOBILE_SEARCH),
        mapImpressions: sum(byMetric.BUSINESS_IMPRESSIONS_DESKTOP_MAPS) + sum(byMetric.BUSINESS_IMPRESSIONS_MOBILE_MAPS),
        totalImpressions:
          sum(byMetric.BUSINESS_IMPRESSIONS_DESKTOP_SEARCH) +
          sum(byMetric.BUSINESS_IMPRESSIONS_MOBILE_SEARCH) +
          sum(byMetric.BUSINESS_IMPRESSIONS_DESKTOP_MAPS) +
          sum(byMetric.BUSINESS_IMPRESSIONS_MOBILE_MAPS),
        callClicks: sum(byMetric.CALL_CLICKS),
        websiteClicks: sum(byMetric.WEBSITE_CLICKS),
        messagingClicks: sum(byMetric.MESSAGING_CLICKS),
        directionRequests: sum(byMetric.BUSINESS_DIRECTION_REQUESTS),
      };

      return { rangeDays: days, totals, byMetric };
    } catch (e: any) {
      this.logger.warn(`GBP performance fetch failed: ${e.message}`);
      return null;
    }
  }

  private async executeReplyToReview(
    integrations: Array<{ provider: string; credentials: Record<string, unknown> }>,
    args: Record<string, unknown>,
    tenantId: string,
    businessId?: string,
  ): Promise<unknown> {
    const gbp = integrations.find(i => i.provider === 'GOOGLE_BUSINESS_PROFILE');
    if (!gbp) throw new BadRequestException('Google Business Profile not connected');

    const reviewId = args.reviewId as string;
    const replyText = args.replyText as string;

    if (!reviewId || !replyText) {
      return { success: false, note: 'Missing reviewId or replyText' };
    }

    // Delegate to the shared GBP v4 service which owns token refresh,
    // account/location resolution, and the PUT .../reviews/{id}:reply call.
    const result = await this.gbpReviews.publishReviewReply(
      tenantId,
      businessId || '',
      reviewId,
    );

    return {
      tool: 'reply_to_review',
      ...result,
      reviewId,
    };
  }

  private async executeGetBusinessInfo(
    integrations: Array<{ provider: string; credentials: Record<string, unknown> }>,
    _args: Record<string, unknown>,
  ): Promise<unknown> {
    const gbp = integrations.find(i => i.provider === 'GOOGLE_BUSINESS_PROFILE');
    if (!gbp) throw new BadRequestException('Google Business Profile not connected');

    const credentials = gbp.credentials as Record<string, unknown>;
    const { locationId } = this.gbpIds(credentials);
    if (!locationId) return { success: false, note: 'No Google Business location configured' };

    try {
      const token = await this.resolveGbpToken(credentials);
      if (!token) return { success: false, note: 'Google credentials available but no access token could be obtained' };

      // Only fields the v1 Location schema actually exposes — an unknown field
      // in the readMask makes Google 400 the whole request.
      const readMask = ['title', 'name', 'websiteUri', 'phoneNumbers', 'storefrontAddress', 'categories'].join(',');
      const url = `${this.gbpBizInfoBase}/locations/${locationId}`;
      const response = await axios.get(url, {
        headers: { Authorization: `Bearer ${token}` },
        params: { readMask },
        timeout: 15000,
      });
      return { success: true, data: response.data };
    } catch (error: any) {
      this.logger.warn(`GBP business info fetch failed: ${error.message}`);
      return { success: false, error: error.message };
    }
  }

  private async executeUpdateBusinessInfo(
    integrations: Array<{ provider: string; credentials: Record<string, unknown> }>,
    args: Record<string, unknown>,
    tenantId: string,
    businessId?: string,
  ): Promise<unknown> {
    const gbp = integrations.find(i => i.provider === 'GOOGLE_BUSINESS_PROFILE');
    if (!gbp) throw new BadRequestException('Google Business Profile not connected');

    // Map tool args to profile patch fields.
    const fields: { website?: string; primaryPhone?: string; description?: string } = {};
    if (args.websiteUrl) fields.website = args.websiteUrl as string;
    if (args.phoneNumbers) fields.primaryPhone = typeof args.phoneNumbers === 'string'
      ? args.phoneNumbers as string
      : (args.phoneNumbers as any)?.primaryPhone as string | undefined;
    if (args.categories) {
      // categories is an array of {name} objects — pass through as description
      // for the patch; categories are handled via the location readMask path.
      // The patchProfileFields method supports website + primaryPhone + description.
    }

    // Delegate to the GBP service which uses the live-verified v4 PATCH
    // endpoint with an updateMask naming exactly the fields set.
    const result = await this.gbpReviews.patchProfileFields(
      tenantId,
      businessId || '',
      fields,
    );
    return {
      tool: 'update_business_info',
      ...result,
      requestedFields: Object.keys(fields),
    };
  }

  private async executePublishPost(
    integrations: Array<{ provider: string; credentials: Record<string, unknown> }>,
    args: Record<string, unknown>,
    tenantId: string,
    businessId?: string,
  ): Promise<unknown> {
    const gbp = integrations.find(i => i.provider === 'GOOGLE_BUSINESS_PROFILE');
    if (!gbp) throw new BadRequestException('Google Business Profile not connected');

    const postText = args.postText as string;
    const topicType = (args.topicType as string) || 'STANDARD';

    if (!postText) return { success: false, note: 'Missing postText' };

    // Publish via the v4 LocalPost API directly (the tool executor carries
    // its own approval gating; no local draft row is needed).
    const result = await this.gbpReviews.publishPostDirect(
      tenantId,
      businessId || '',
      postText,
      topicType,
    );

    return {
      tool: 'publish_post',
      ...result,
      draft: { text: postText, topicType },
    };
  }

  private async executeSeoTool(
    name: string,
    args: Record<string, unknown>,
    integrations: Array<{ provider: string; credentials: Record<string, unknown> }>,
  ): Promise<unknown> {
    const keyword = args.keyword as string;
    const url = args.url as string;
    const location = args.location as string;
    const gbp = integrations.find((i) => i.provider === 'GOOGLE_BUSINESS_PROFILE');

    if (gbp) {
      // Live data: profile-driven SEO score + recommended local keywords +
      // area competitors, computed from the connected Google Business Profile.
      const report = await this.gbpReportService.generateReport(gbp.credentials);
      if (report) {
        return {
          tool: name,
          keyword,
          url,
          location,
          businessName: report.businessName,
          businessSummary: report.businessSummary,
          seoScore: report.seoScore,
          seoFactors: report.seoFactors,
          missingKeywords: report.missingKeywords,
          note: 'Live SEO analysis from your connected Google Business Profile (on-profile levers + recommended local keywords). Nearby competitor data is not available from the connected Google APIs, so it is not listed.',
          timestamp: new Date().toISOString(),
        };
      }
    }

    return {
      tool: name,
      keyword,
      url,
      location,
      note: 'No connected Google Business Profile is available for live SEO analysis. Connect your Google account to get your SEO score and recommended local keywords.',
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * `track_rankings` — a REAL local (Google Maps) rank check via the browser
   * provider, persisted as a RankingSnapshot. This is the only rank source
   * that returns genuine local positions today (Google API keys are not
   * authorized; DataForSEO local modules 404). No position is fabricated:
   * not-found-within-depth is NOT_FOUND, a blocked/failed browser is API_ERROR.
   */
  private async executeRankCheck(
    context: { tenantId: string; businessId?: string },
    args: Record<string, unknown>,
  ): Promise<unknown> {
    if (!context.businessId) {
      return {
        tool: 'track_rankings',
        status: 'API_ERROR',
        note: 'No businessId in context — a rank check needs a business to tie the observation to.',
        timestamp: new Date().toISOString(),
      };
    }
    const r = await this.localRank.checkLocalRank(context.tenantId, context.businessId, {
      term: (args.keyword as string) || undefined,
      keywordId: (args.keywordId as string) || undefined,
      depth: args.depth ? Number(args.depth) : 20,
    });

    // P1.7 — persist the VERIFIED rank observation (only a real OBSERVED
    // position, not a NOT_FOUND) so the growth/reporting agents can cite it.
    if (r.status === 'OBSERVED' && r.position != null && context.businessId) {
      this.memory
        .record({
          tenantId: context.tenantId,
          businessId: context.businessId,
          category: 'ranking',
          key: (args.keyword as string) || `kw_${r.keywordId || 'latest'}`,
          value: { position: r.position, observedAt: new Date().toISOString(), source: 'google_maps', checkDepth: r.checkDepth },
          source: 'VERIFIED_API',
          ttlDays: 7,
        })
        .catch(() => undefined);
    }

    return {
      tool: 'track_rankings',
      status: r.status,
      position: r.position,
      notFound: r.status === 'NOT_FOUND' || r.position === null,
      matchedName: r.matchedName,
      matchedUrl: r.matchedUrl,
      searchQuery: r.searchQuery,
      results: (r.results || []).slice(0, 10),
      checkDepth: r.checkDepth,
      snapshotId: r.snapshotId,
      note:
        r.status === 'OBSERVED'
          ? `Business observed at real position #${r.position} in the live Google Maps results.`
          : r.status === 'NOT_FOUND'
            ? `Business not found within the top ${r.checkDepth} live results (honest NOT_FOUND, not rank 101).`
            : r.error,
      timestamp: new Date().toISOString(),
    };
  }

  private async executeAuditWebsite(
    args: Record<string, unknown>,
    integrations: Array<{ provider: string; credentials: Record<string, unknown> }>,
  ): Promise<unknown> {
    const gbp = integrations.find((i) => i.provider === 'GOOGLE_BUSINESS_PROFILE');
    let targetUrl = (args.url as string) || undefined;
    // If no URL was given, audit the connected business's own website.
    if (!targetUrl && gbp) {
      targetUrl = await this.fetchBusinessWebsite(gbp.credentials);
    }

    const audit = await this.websiteAuditService.auditSite(targetUrl, targetUrl);

    return {
      tool: 'audit_website',
      ...audit,
      note: audit.reachable
        ? `Live on-page audit of ${audit.url} (score ${audit.score}/100). Recommendations below are from the page that was actually served.`
        : 'Website audit could not be completed — see recommendations for why.',
      timestamp: new Date().toISOString(),
    };
  }

  /** Pull the connected business's website URL from the live GBP profile. */
  private async fetchBusinessWebsite(credentials: Record<string, unknown>): Promise<string | undefined> {
    try {
      const report = await this.gbpReportService.generateReport(credentials);
      return report?.website;
    } catch {
      return undefined;
    }
  }

  private async executeAnalytics(
    integrations: Array<{ provider: string; credentials: Record<string, unknown> }>,
    args: Record<string, unknown>,
    tenantId: string,
    businessId?: string,
  ): Promise<unknown> {
    const gbp = integrations.find(i => i.provider === 'GOOGLE_BUSINESS_PROFILE');

    if (gbp) {
      const [performance, report] = await Promise.all([
        this.fetchGbpPerformance(gbp.credentials),
        this.gbpReportService.generateReport(gbp.credentials),
      ]);

      // P1.7 — persist the VERIFIED live performance totals as business memory
      // (short TTL: live data goes stale). Fire-and-forget; never blocks the
      // tool result or records a fabricated value (only what the API returned).
      if (performance?.totals && businessId) {
        const t = performance.totals as Record<string, unknown>;
        this.memory
          .record({
            tenantId,
            businessId,
            category: 'performance',
            key: 'impressions30d',
            value: t.totalImpressions ?? null,
            source: 'VERIFIED_API',
            ttlDays: 2,
          })
          .catch(() => undefined);
        this.memory
          .record({
            tenantId,
            businessId,
            category: 'performance',
            key: 'clicks30d',
            value: {
              call: t.callClicks ?? null,
              website: t.websiteClicks ?? null,
              messaging: t.messagingClicks ?? null,
              directions: t.directionRequests ?? null,
            },
            source: 'VERIFIED_API',
            ttlDays: 2,
          })
          .catch(() => undefined);
      }

      return {
        tool: 'get_analytics',
        source: 'google_business_profile',
        ...(performance ? performance : { rangeDays: 30, totals: null, byMetric: {} }),
        report,
      };
    }

    return {
      tool: 'get_analytics',
      note: 'No connected Google Business Profile is available for live analytics. Connect your Google account to see real performance data, SEO/optimization scores and recommended local keywords.',
      timestamp: new Date().toISOString(),
    };
  }

  private async executeCrm(
    name: string,
    args: Record<string, unknown>,
    context: { tenantId: string; businessId?: string },
  ): Promise<unknown> {
    const input = {
      name: (args.customerName as string) || (args.name as string),
      email: args.email as string | undefined,
      phone: args.phone as string | undefined,
      source: (args.source as string) || (name === 'update_crm' ? 'CRM_UPDATE' : 'AGENT'),
      status: args.status as string | undefined,
      notes: args.notes as string | undefined,
      tags: args.tags,
      customFields: args.customFields,
    };
    const res = await this.crmProvider.upsertLead(context.tenantId, context.businessId, input);
    return {
      tool: name,
      customerName: input.name,
      email: input.email,
      phone: input.phone,
      provider: res.provider,
      crmConfigured: this.crmProvider.isConfigured(),
      persisted: res.persisted,
      live: res.live,
      externalId: res.externalId,
      note: res.note,
      timestamp: new Date().toISOString(),
    };
  }

  private async executeContentGeneration(
    name: string,
    args: Record<string, unknown>,
  ): Promise<unknown> {
    const prompt = args.prompt as string;
    const tone = (args.tone as string) || 'professional';
    const length = (args.length as string) || 'medium';

    try {
      if (name === 'generate_image') {
        const response = await this.openaiClient.images.generate({
          model: 'dall-e-3',
          prompt,
          n: 1,
          size: '1024x1024',
        });
        return { success: true, url: response.data[0]?.url, revisedPrompt: response.data[0]?.revised_prompt };
      }

      const messages: any[] = [
        {
          role: 'system',
          content: `You are a content creation assistant. Generate content with a ${tone} tone, approximately ${length} length.`,
        },
        { role: 'user', content: prompt },
      ];

      // Same provider/model selection as agent runs (honours LLM_PROVIDER).
      const response = await this.llm.selectClient().chat.completions.create({
        model: this.llm.selectModel('CONTENT_STRATEGY'),
        max_tokens: 2048,
        temperature: 0.7,
        messages,
      });

      return { success: true, content: response.choices[0]?.message?.content };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  }

  private async executeCommunication(
    name: string,
    args: Record<string, unknown>,
    context: { tenantId: string; businessId?: string },
  ): Promise<unknown> {
    const channel = name === 'send_whatsapp' ? 'WHATSAPP' : 'IN_APP';
    const input = {
      userId: args.userId as string | undefined,
      businessId: context.businessId,
      channel,
      type: (args.type as string) || channel,
      title: args.title as string | undefined,
      message: args.message as string,
    };
    const res = await this.notificationProvider.send(context.tenantId, input);
    // B6 — meter messaging consumption (mock and live deliveries both count).
    this.usageService
      .record('MESSAGING', context.tenantId, {
        businessId: context.businessId,
        amount: 1,
        metadata: { channel: input.channel, provider: res.provider, live: res.live },
      })
      .catch(() => undefined);
    return {
      tool: name,
      recipient: args.recipient,
      message: input.message,
      channel,
      provider: res.provider,
      notificationConfigured: this.notificationProvider.isConfigured(),
      delivered: res.delivered,
      live: res.live,
      persisted: res.persisted,
      externalId: res.externalId,
      note: res.note,
      timestamp: new Date().toISOString(),
    };
  }

  private async executeDispatch(
    args: Record<string, unknown>,
    context: { tenantId: string; businessId?: string; taskId?: string; integrations: Array<Record<string, unknown>> },
  ): Promise<unknown> {
    const agentCodes = (args.agentCodes || args.codes || []) as string[];
    const task = String(args.task || args.brief || '').trim();
    return this.orchestratorService.dispatch({
      tenantId: context.tenantId,
      businessId: context.businessId,
      taskId: context.taskId as string,
      agentCodes,
      task,
    });
  }

  private generateCallId(): string {
    return `call_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }
}

import { BadRequestException, Injectable } from '@nestjs/common';
import { LLMProviderService } from './llm-provider.service';
import { PrismaService } from '../database/prisma.service';

export interface LlmChatResult {
  ok: boolean;
  text?: string;
  model?: string;
  error?: string;
  context: {
    businessName: string | null;
    gbpConnected: boolean;
    asOf: string;
    dataPoints: number;
  };
}

/**
 * WALKIN AI assistant — the customer-facing growth chat.
 * Honesty rule (matches LLMProviderService): the prompt is built ONLY from
 * real workspace data (business record, health score, recommendations,
 * reviews, tasks, integrations). If the LLM provider is not configured or a
 * call fails, we return { ok: false } — the UI shows a truthful fallback and
 * never presents invented analysis.
 */
@Injectable()
export class LlmChatService {
  constructor(
    private readonly llm: LLMProviderService,
    private readonly prisma: PrismaService,
  ) {}

  async chat(
    tenantId: string | undefined,
    body: {
      message: string;
      history?: Array<{ role: string; content: string }>;
      businessId?: string;
    },
  ): Promise<LlmChatResult> {
    if (!tenantId) {
      throw new BadRequestException('The assistant is a workspace feature — sign in to your tenant account.');
    }
    if (!body?.message?.trim()) {
      throw new BadRequestException('message is required');
    }

    const p = this.prisma.client;

    // The caller's own businesses (tenant is the source of truth — never a
    // client-supplied id outside the tenant).
    const businesses = await p.business.findMany({
      where: { tenantId },
      orderBy: { updatedAt: 'desc' },
      take: 50,
    });
    const business = body.businessId
      ? (businesses.find((b) => b.id === body.businessId) ?? null)
      : (businesses[0] ?? null);

    if (!business) {
      return {
        ok: false,
        error:
          'You have no business in this workspace yet. Complete onboarding (add your business), connect your Google Business Profile, and I can work with your real data.',
        context: {
          businessName: null,
          gbpConnected: false,
          asOf: new Date().toISOString(),
          dataPoints: 0,
        },
      };
    }

    // Real context only.
    const [health, recs, reviewAgg, unanswered, recentTasks, integrations] =
      await Promise.all([
        p.healthScore.findFirst({
          where: { businessId: business.id },
          orderBy: { createdAt: 'desc' },
        }),
        p.recommendation.findMany({
          where: { businessId: business.id },
          orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
          take: 12,
          select: {
            id: true,
            title: true,
            priority: true,
            status: true,
            recommendedAction: true,
            source: true,
            aiGenerated: true,
            confidence: true,
            createdAt: true,
          },
        }),
        p.review.aggregate({
          where: { businessId: business.id },
          _avg: { rating: true },
          _count: { _all: true },
        }),
        p.review.count({ where: { businessId: business.id, response: null } }),
        p.task.findMany({
          where: { businessId: business.id },
          orderBy: { createdAt: 'desc' },
          take: 6,
          select: { id: true, title: true, status: true, type: true, createdAt: true },
        }),
        p.integration.findMany({
          where: { businessId: business.id },
          select: { id: true, provider: true, status: true },
        }),
      ]);

    const pending = recs.filter((r) => r.status === 'PENDING');
    const gbpConnected = integrations.some(
      (i) => i.provider === 'GOOGLE_BUSINESS_PROFILE' && i.status === 'CONNECTED',
    );

    const lines: string[] = [];
    lines.push(`BUSINESS: ${business.name} (${business.industry || business.category})${business.city ? ` · ${business.city}` : ''}`);
    lines.push(`GOOGLE BUSINESS PROFILE connected: ${gbpConnected ? 'YES' : 'NO (actions that need it are limited until connected)'}`);
    if (business.website) lines.push(`Website: ${business.website}`);

    if (health) {
      lines.push(
        `HEALTH SCORE (WalkIn-calculated, not Google's): ${health.overallScore ?? 'insufficient data'}/100 · status ${health.status}`,
      );
    } else {
      lines.push('HEALTH SCORE: not computed yet');
    }

    lines.push(
      `REVIEWS: ${reviewAgg._count._all} total · average rating ${reviewAgg._avg.rating?.toFixed(1) ?? 'n/a'} · ${unanswered} awaiting a reply`,
    );

    lines.push(
      `RECOMMENDATIONS: ${recs.length} on file · ${pending.length} pending approval. Top items:`,
      ...recs
        .slice(0, 8)
        .map(
          (r) =>
            `  - [${r.priority} · ${r.status}] ${r.title}${r.recommendedAction ? ` → ${r.recommendedAction}` : ''}`,
        ),
    );

    if (recentTasks.length) {
      lines.push(
        `RECENT AGENT WORK: ${recentTasks.map((t) => `${t.title || t.type} (${t.status})`).join('; ')}`,
      );
    }

    const system = [
      'You are WALKIN AI, the Chief Growth Officer of WalkIn Engine — an autonomous AI team that grows local businesses through their Google Business Profile.',
      'Ground every answer in the WORKING DATA below. If a question needs data that is missing, say exactly what is missing (e.g. "connect your Google Business Profile to see live performance") and do not invent numbers.',
      'Style: plain business language for a shop owner, not a marketer. Short, concrete, action-oriented. Prefer 3-5 bullets. Always end with the single most important next step.',
      'When you reference an AI-generated item, label it as a draft that the owner approves — the owner is always in control.',
      '',
      'WORKING DATA (live, as of the request):',
      ...lines,
    ].join('\n');

    const userMsg = [
      ...(body.history ?? [])
        .slice(-6)
        .map((m) => `${m.role === 'assistant' ? 'ASSISTANT' : 'OWNER'}: ${m.content}`),
      `OWNER: ${body.message}`,
    ].join('\n');

    const res = await this.llm.generateText({
      system,
      user: userMsg,
      temperature: 0.4,
      maxTokens: 900,
    });

    if (!res.ok || !res.text) {
      return {
        ok: false,
        error:
          res.error?.includes('not configured')
            ? 'The AI engine is not configured on this environment yet, so I cannot generate an analysis. Your data is safe — this is a capability, not a data, problem.'
            : 'I could not complete that right now. Please try again in a moment.',
        context: {
          businessName: business.name,
          gbpConnected,
          asOf: new Date().toISOString(),
          dataPoints:
            recs.length + recentTasks.length + integrations.length + (health ? 1 : 0) + 1,
        },
      };
    }

    return {
      ok: true,
      text: res.text,
      model: res.model,
      context: {
        businessName: business.name,
        gbpConnected,
        asOf: new Date().toISOString(),
        dataPoints:
          recs.length + recentTasks.length + integrations.length + (health ? 1 : 0) + 1,
      },
    };
  }
}

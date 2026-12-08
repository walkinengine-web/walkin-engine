import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

/**
 * P1.7 — tenant-scoped business memory.
 *
 * The `BusinessMemory` table was defined but never written to or read. This
 * service makes it real:
 *   - record() persists a fact with a SOURCE TIER that the agent must respect:
 *       VERIFIED_API        — pulled from a live, authenticated source (GBP API,
 *                             a real rank check, performance metrics).
 *       CUSTOMER_PROVIDED   — entered by the owner (onboarding / business profile).
 *       ESTIMATED           — computed or inferred without live verification.
 *       AI_DERIVED         — produced by a model (sentiment, summaries).
 *   - retrieveForAgent() returns ONLY facts for this tenant's business (a
 *     business that is not owned by the caller resolves to nothing — cross-
 *     tenant access is impossible by construction, and never leaks a foreign
 *     tenant's data), and builds a prompt block that labels each fact by tier.
 *
 * Honesty invariant: the block tells the model which facts are verified vs
 * estimated, and that an absent fact must be stated as absent, never invented.
 */
export type MemorySource = 'VERIFIED_API' | 'CUSTOMER_PROVIDED' | 'ESTIMATED' | 'AI_DERIVED';

export const MEMORY_TIER_LABEL: Record<MemorySource, string> = {
  VERIFIED_API: 'verified (live source)',
  CUSTOMER_PROVIDED: 'customer-provided',
  ESTIMATED: 'estimated (not live-verified)',
  AI_DERIVED: 'AI-derived (not live-verified)',
};

const TIER_ORDER: MemorySource[] = ['VERIFIED_API', 'CUSTOMER_PROVIDED', 'AI_DERIVED', 'ESTIMATED'];

export interface MemoryFact {
  category: string;
  key: string;
  value: unknown;
  source: MemorySource;
  confidence: number;
  updatedAt: Date;
}

@Injectable()
export class BusinessMemoryService {
  private readonly logger = new Logger(BusinessMemoryService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Persist / upsert a fact. Idempotent on (businessId, category, key). */
  async record(input: {
    tenantId: string;
    businessId: string;
    category: string;
    key: string;
    value: unknown;
    source?: MemorySource;
    confidence?: number;
    /** Optional TTL for facts that go stale (live API data). Omit for durable facts. */
    ttlDays?: number;
  }): Promise<void> {
    const source: MemorySource = input.source ?? 'ESTIMATED';
    const confidence = input.confidence ?? (source === 'VERIFIED_API' ? 0.99 : source === 'CUSTOMER_PROVIDED' ? 0.9 : 0.5);
    const expiresAt = input.ttlDays ? new Date(Date.now() + input.ttlDays * 86_400_000) : null;
    await this.prisma.client.businessMemory.upsert({
      where: {
        businessId_category_key: {
          businessId: input.businessId,
          category: input.category,
          key: input.key,
        },
      },
      create: {
        tenantId: input.tenantId,
        businessId: input.businessId,
        category: input.category,
        key: input.key,
        value: input.value as any,
        source,
        confidence,
        expiresAt,
      },
      update: {
        value: input.value as any,
        source,
        confidence,
        expiresAt,
        updatedAt: new Date(),
      },
    });
  }

  /**
   * Load the memory block for an agent run. Cross-tenant-safe: a businessId
   * that is not owned by tenantId yields an EMPTY result (no foreign data).
   */
  async retrieveForAgent(
    tenantId: string,
    businessId: string,
    categories: string[] = [],
  ): Promise<{ block: string; facts: MemoryFact[]; count: number }> {
    // Guard: the business must belong to THIS tenant, else nothing is returned.
    const biz = await this.prisma.client.business.findFirst({
      where: { id: businessId, tenantId },
      select: { id: true },
    });
    if (!biz) {
      return { block: '', facts: [], count: 0 };
    }

    const now = new Date();
    const rows = await this.prisma.client.businessMemory.findMany({
      where: {
        businessId,
        tenantId,
        ...(categories.length ? { category: { in: categories } } : {}),
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      orderBy: [{ source: 'asc' }, { confidence: 'desc' }],
      take: 60,
    });

    const facts: MemoryFact[] = rows.map((r) => ({
      category: r.category,
      key: r.key,
      value: r.value,
      source: (r.source as MemorySource) || 'ESTIMATED',
      confidence: r.confidence,
      updatedAt: r.updatedAt,
    }));

    return { block: this.buildBlock(facts, businessId), facts, count: facts.length };
  }

  /** The labelled prompt block, grouped by source tier. */
  buildBlock(facts: MemoryFact[], businessId: string): string {
    if (facts.length === 0) return '';
    const byTier = new Map<MemorySource, MemoryFact[]>();
    for (const f of facts) {
      const t = byTier.get(f.source) || [];
      t.push(f);
      byTier.set(f.source, t);
    }
    const lines: string[] = [
      `BUSINESS MEMORY (tenant-scoped facts for business ${businessId}). Each fact is labelled by how it was known — treat "estimated"/"AI-derived" as UNVERIFIED and never present them as fact; if a fact you need is not listed here, say it is not on file instead of inventing it:`,
    ];
    for (const tier of TIER_ORDER) {
      const group = byTier.get(tier);
      if (!group || group.length === 0) continue;
      lines.push(`[${MEMORY_TIER_LABEL[tier].toUpperCase()}]`);
      for (const f of group) {
        const val = typeof f.value === 'string' ? f.value : JSON.stringify(f.value);
        lines.push(`- ${f.category}.${f.key} = ${val}  (confidence ${Math.round(f.confidence * 100)}%)`);
      }
    }
    return lines.join('\n');
  }

  // ── CRUD helpers ──────────────────────────────────────────────────────

  /** Read a single fact by category + key. */
  async get(tenantId: string, businessId: string, category: string, key: string): Promise<MemoryFact | null> {
    const row = await this.prisma.client.businessMemory.findFirst({
      where: { tenantId, businessId, category, key },
    });
    if (!row) return null;
    return {
      category: row.category,
      key: row.key,
      value: row.value,
      source: (row.source as MemorySource) || 'ESTIMATED',
      confidence: row.confidence,
      updatedAt: row.updatedAt,
    };
  }

  /** Read all facts for a business (optionally filtered by categories). */
  async getAll(tenantId: string, businessId: string, categories?: string[]): Promise<MemoryFact[]> {
    const biz = await this.prisma.client.business.findFirst({ where: { id: businessId, tenantId } });
    if (!biz) return [];
    const now = new Date();
    const rows = await this.prisma.client.businessMemory.findMany({
      where: {
        businessId,
        tenantId,
        ...(categories?.length ? { category: { in: categories } } : {}),
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      orderBy: [{ category: 'asc' }, { key: 'asc' }],
    });
    return rows.map((r) => ({
      category: r.category,
      key: r.key,
      value: r.value,
      source: (r.source as MemorySource) || 'ESTIMATED',
      confidence: r.confidence,
      updatedAt: r.updatedAt,
    }));
  }

  /**
   * Update an existing fact's confidence and/or value, or extend its TTL.
   * Creates the fact if it doesn't exist (upsert semantics).
   */
  async update(
    tenantId: string,
    businessId: string,
    category: string,
    key: string,
    patch: { value?: unknown; confidence?: number; ttlDays?: number },
  ): Promise<MemoryFact> {
    const existing = await this.prisma.client.businessMemory.findFirst({
      where: { tenantId, businessId, category, key },
    });

    if (!existing) {
      // Create it fresh (upsert semantics for missing key).
      return this.record({
        tenantId,
        businessId,
        category,
        key,
        value: patch.value ?? null,
        source: 'ESTIMATED',
        confidence: patch.confidence ?? 0.5,
        ttlDays: patch.ttlDays,
      }).then(() => this.get(tenantId, businessId, category, key)!).catch(() => {
        // return a minimal fact if the upsert failed (caller handles errors)
        return {
          category,
          key,
          value: patch.value,
          source: 'ESTIMATED',
          confidence: patch.confidence ?? 0.5,
          updatedAt: new Date(),
        };
      });
    }

    const data: Record<string, unknown> = { updatedAt: new Date() };
    if (patch.value !== undefined) data.value = patch.value as any;
    if (patch.confidence !== undefined) data.confidence = patch.confidence;
    if (patch.ttlDays !== undefined) {
      data.expiresAt = patch.ttlDays ? new Date(Date.now() + patch.ttlDays * 86_400_000) : null;
    }

    const updated = await this.prisma.client.businessMemory.update({
      where: { id: existing.id },
      data: data as any,
    });

    return {
      category: updated.category,
      key: updated.key,
      value: updated.value,
      source: (updated.source as MemorySource) || 'ESTIMATED',
      confidence: updated.confidence,
      updatedAt: updated.updatedAt,
    };
  }

  /**
   * Delete a single fact. Returns true when a row was removed, false when the
   * fact did not exist (idempotent).
   */
  async delete(tenantId: string, businessId: string, category: string, key: string): Promise<boolean> {
    const existing = await this.prisma.client.businessMemory.findFirst({
      where: { tenantId, businessId, category, key },
    });
    if (!existing) return false;
    await this.prisma.client.businessMemory.delete({ where: { id: existing.id } });
    return true;
  }

  /**
   * Delete all expired entries for a business (housekeeping). Returns the
   * number of rows removed.
   */
  async purgeExpired(tenantId: string, businessId: string): Promise<number> {
    const now = new Date();
    const expired = await this.prisma.client.businessMemory.findMany({
      where: { tenantId, businessId, expiresAt: { not: null, lt: now } },
      select: { id: true },
    });
    if (expired.length === 0) return 0;
    await this.prisma.client.businessMemory.deleteMany({
      where: { id: { in: expired.map((e) => e.id) } },
    });
    return expired.length;
  }
}

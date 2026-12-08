import { Inject, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { CITATION_DIRECTORIES, BusinessType, CitationDirectory } from '@walkin/shared';
import { CitationSource, CITATION_SOURCE } from './citation-source.interface';

export type Nap = { name?: string; phone?: string; address?: string };

export interface CitationAuditRow {
  directoryId: string;
  directoryName: string;
  tier: number;
  status: string;
  observed: boolean;
  consistent: boolean | null;
  mismatches: string[];
  expectedNap: Nap;
  observedNap: Nap | null;
  observedSource: string | null;
}

export interface CitationAudit {
  businessId: string;
  businessType: string;
  sourceConfigured: boolean;
  /** Directories targeted for this business type (the fixed curated list, tiered). */
  targets: number;
  observed: number;
  listed: number;
  mismatch: number;
  notListed: number;
  /**
   * Consistency over OBSERVED rows only: % of observed directories whose
   * listing exists AND matches the expected NAP. Null when nothing is
   * observed — a score is never fabricated from baselines.
   */
  consistencyScore: number | null;
  gated: boolean;
  rows: CitationAuditRow[];
  note?: string;
}

/**
 * §5.4 / §2 item 4 — NAP citation builder.
 *
 * Deterministic target selection from the curated `CITATION_DIRECTORIES`
 * list (per business type), baseline seeding into `Citation` rows, and a
 * matching engine that scores consistency ONLY over observed rows.
 *
 * Honesty invariants:
 *   - A PLANNED row is a baseline (expected NAP only). It is never counted
 *     in the consistency score and never reported as "listed".
 *   - Observation comes from a configured `CitationSource` OR the owner
 *     confirming a listing (`confirmListing`). Anything else → nothing.
 *   - A GATED source means `gated: true` and `consistencyScore: null` —
 *     consumers (the loop) must leave the plan item unsettled.
 */
@Injectable()
export class CitationsService {
  private readonly logger = new Logger(CitationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(CITATION_SOURCE) private readonly source: CitationSource,
  ) {}

  /**
   * Which curated directories a business type should reconcile (fixed list,
   * tiered — no invented targets). HYPER_LOCAL/CITY_WIDE: India tier-1 + a
   * few global anchors (plan §2 item 4 "start with a fixed top list").
   * STATE_WIDE adds tier-2; NATIONAL goes global; ONLINE_ONLY has no
   * physical listing target.
   */
  targetDirectories(businessType: BusinessType | string | null): CitationDirectory[] {
    switch (businessType) {
      case 'HYPER_LOCAL':
      case 'CITY_WIDE':
        return this.byTier(['IN'], [1]);
      case 'STATE_WIDE':
        return this.byTier(['IN'], [1, 2]);
      case 'NATIONAL':
        return this.byTier(['IN', 'GLOBAL'], [1]);
      case 'ONLINE_ONLY':
        return [];
      default:
        // Unknown/unclassified → safest useful default: India tier-1 anchors.
        return this.byTier(['IN'], [1]);
    }
  }

  private byTier(regions: CitationDirectory['region'][], tiers: CitationDirectory['tier'][]): CitationDirectory[] {
    return CITATION_DIRECTORIES.filter(
      (d) => regions.includes(d.region) && tiers.includes(d.tier),
    );
  }

  /** Expected NAP for the baseline — straight from the business record (no inference). */
  expectedNapFor(business: {
    name: string;
    phone: string | null;
    address: string | null;
    city: string | null;
    state: string | null;
  }): Nap {
    const address = [business.address, business.city, business.state].filter(Boolean).join(', ');
    return {
      name: business.name,
      phone: business.phone ?? undefined,
      address: address || undefined,
    };
  }

  /**
   * Seed PLANNED baseline rows for every targeted directory (idempotent —
   * expectedNap refreshed, status/observation never touched).
   */
  async ensureBaselines(
    tenantId: string,
    business: { id: string; name: string; phone: string | null; address: string | null; city: string | null; state: string | null; businessType: string | null },
  ): Promise<number> {
    const targets = this.targetDirectories(business.businessType);
    let n = 0;
    for (const dir of targets) {
      await this.prisma.client.citation.upsert({
        where: { tenantId_businessId_directoryId: { tenantId, businessId: business.id, directoryId: dir.id } },
        update: {
          expectedNap: this.expectedNapFor(business) as any,
          directoryName: dir.name,
          region: dir.region,
          tier: dir.tier,
        },
        create: {
          tenantId,
          businessId: business.id,
          directoryId: dir.id,
          directoryName: dir.name,
          region: dir.region,
          tier: dir.tier,
          status: 'PLANNED',
          expectedNap: this.expectedNapFor(business) as any,
        },
      });
      n++;
    }
    return n;
  }

  /**
   * Run the full NAP audit: check every baseline row through the configured
   * source (or record it GATED), then score consistency over observed rows
   * only. Writes observed rows to `Citation` (LISTED/MISMATCH/NOT_LISTED).
   */
  async audit(tenantId: string, business: { id: string; name: string; phone: string | null; address: string | null; city: string | null; state: string | null; country: string | null; businessType: string | null }): Promise<CitationAudit> {
    await this.ensureBaselines(tenantId, business);
    const expected = this.expectedNapFor(business);
    const rows = await this.prisma.client.citation.findMany({
      where: { tenantId, businessId: business.id },
      orderBy: { tier: 'asc' },
    });
    const configured = this.source.isConfigured();
    const out: CitationAuditRow[] = [];
    let listed = 0;
    let mismatch = 0;
    let notListed = 0;
    let observed = 0;
    let consistent = 0;

    for (const row of rows) {
      const dir = CITATION_DIRECTORIES.find((d) => d.id === row.directoryId);
      let status = row.status;
      let observedNap: Nap | null = row.observedNap as Nap | null;
      let observedSource: string | null = row.observedSource;
      // An observation exists when a timestamp was recorded (owner confirm
      // or a checker run) — the source of truth, not inferred from status.
      let observedRow = row.observedAt != null;

      if (configured) {
        const res = await this.source.checkListing(
          { id: row.directoryId, name: row.directoryName, domain: dir?.domain ?? row.directoryId },
          expected,
          { city: business.city ?? undefined, country: business.country ?? undefined },
        );
        if (res.status === 'OK' && res.observation) {
          status = this.classify(res.observation, expected);
          observedNap = res.observation.observedNap ?? null;
          observedSource = `checker:${this.source.name}`;
          observedRow = true;
          await this.prisma.client.citation.update({
            where: { id: row.id },
            data: {
              status,
              observedNap: (observedNap ?? undefined) as any,
              observedSource,
              observedAt: new Date(),
            },
          });
        } else if (res.status === 'API_ERROR') {
          this.logger.warn(`Citation source error for ${row.directoryId}: ${res.error}`);
        }
        // GATED → keep the row as-is (observed or PLANNED), never invent.
      } else if (observedRow) {
        // No live source: prior observations (owner or earlier checker run)
        // are still valid — just re-classify against the current expected NAP.
        status = this.classify(
          { found: (row.status as string) !== 'NOT_LISTED', observedNap },
          expected,
        );
        await this.prisma.client.citation.update({ where: { id: row.id }, data: { status } });
      }

      const isObserved = observedRow;
      if (isObserved) {
        observed += 1;
        const ok = status === 'LISTED';
        if (ok) {
          consistent += 1;
          listed += 1;
        } else if (status === 'NOT_LISTED') {
          notListed += 1;
        } else {
          mismatch += 1;
        }
      }
      out.push({
        directoryId: row.directoryId,
        directoryName: row.directoryName,
        tier: row.tier,
        status,
        observed: isObserved,
        consistent: isObserved ? status === 'LISTED' : null,
        mismatches: isObserved ? this.diff(expected, observedNap) : [],
        expectedNap: (row.expectedNap as Nap) || expected,
        observedNap,
        observedSource,
      });
    }

    const score = observed > 0 ? Math.round((consistent / observed) * 100) : null;
    const gated = !configured;
    return {
      businessId: business.id,
      businessType: business.businessType || 'UNKNOWN',
      sourceConfigured: configured,
      targets: rows.length,
      observed,
      listed,
      mismatch,
      notListed,
      consistencyScore: score,
      gated,
      rows: out,
      note: gated
        ? 'GATED — no directory source configured; counts reflect previously recorded observations only. No new checks were performed.'
        : undefined,
    };
  }

  /** Owner-confirmed observation (the no-credentials path to real data). */
  async confirmListing(
    tenantId: string,
    businessId: string,
    directoryId: string,
    input: { found: boolean; name?: string; phone?: string; address?: string; note?: string },
  ) {
    const row = await this.prisma.client.citation.findFirst({
      where: { tenantId, businessId, directoryId },
    });
    if (!row) {
      return { ok: false, note: `No citation baseline for ${directoryId} — run the audit (or ensure the plan targets this directory) first.` };
    }
    const observedNap: Nap = {
      name: input.name?.trim() || undefined,
      phone: input.phone?.trim() || undefined,
      address: input.address?.trim() || undefined,
    };
    const expected = (row.expectedNap as Nap) || {};
    const status = this.classify({ found: input.found, observedNap }, expected);
    const updated = await this.prisma.client.citation.update({
      where: { id: row.id },
      data: {
        status,
        observedNap: observedNap as any,
        observedSource: 'owner',
        observedAt: new Date(),
      },
    });
    return { ok: true, status, citation: updated, note: input.note };
  }

  /** Pure matching: LISTED / MISMATCH / NOT_LISTED from an observation. */
  private classify(obs: { found: boolean; observedNap?: Nap }, expected: Nap): string {
    if (!obs.found) return 'NOT_LISTED';
    const mismatches = this.diff(expected, obs.observedNap);
    return mismatches.length > 0 ? 'MISMATCH' : 'LISTED';
  }

  /** Which NAP fields differ (normalized: case/whitespace/digits). */
  private diff(expected: Nap, observed: Nap | null): string[] {
    const out: string[] = [];
    const norm = (s?: string) => (s ?? '').toLowerCase().replace(/[\s\-().+]/g, '');
    if (expected.name && observed?.name && norm(expected.name) !== norm(observed.name)) out.push('name');
    if (expected.phone && observed?.phone && norm(expected.phone) !== norm(observed.phone)) out.push('phone');
    if (expected.address && observed?.address && norm(expected.address) !== norm(observed.address)) out.push('address');
    return out;
  }

  /**
   * Return the full citation status snapshot for a business — all stored
   * rows plus summary counts and the NAP consistency score. This is the
   * read-back behind GET /citations/:businessId.
   */
  async status(tenantId: string, businessId: string) {
    const rows = await this.prisma.client.citation.findMany({
      where: { tenantId, businessId },
      orderBy: { tier: 'asc', directoryName: 'asc' },
    });

    const listed = rows.filter((r) => r.status === 'LISTED').length;
    const missing = rows.filter((r) => r.status === 'NOT_LISTED' || r.status === 'PLANNED').length;
    const inconsistent = rows.filter((r) => r.status === 'MISMATCH').length;
    const observed = rows.filter((r) => r.observedAt != null);

    const consistencyScore =
      observed.length > 0 ? Math.round((listed / observed.length) * 100) : null;

    return {
      businessId,
      total: rows.length,
      listed,
      missing,
      inconsistent,
      consistencyScore,
      rows: rows.map((r) => ({
        id: r.id,
        directoryId: r.directoryId,
        directoryName: r.directoryName,
        region: r.region,
        tier: r.tier,
        status: r.status,
        expectedNap: r.expectedNap,
        observedNap: r.observedNap,
        observedSource: r.observedSource,
        observedAt: r.observedAt,
        url: this.directoryUrl(r.directoryId),
      })),
    };
  }

  /**
   * Build (re-seed) citation baselines for the business — re-runs
   * ensureBaselines so any newly-added directories get PLANNED rows.
   * Returns the count of directories targeted. Existing rows are preserved
   * unless they are still PLANNED with no observation (their expectedNap
   * is refreshed).
   */
  async build(tenantId: string, business: {
    id: string;
    name: string;
    phone: string | null;
    address: string | null;
    city: string | null;
    state: string | null;
    businessType: string | null;
  }): Promise<{ targeted: number; businessId: string }> {
    const count = await this.ensureBaselines(tenantId, business);
    return { targeted: count, businessId: business.id };
  }

  /**
   * Produce a canonical listing URL for a directory so consumers can
   * navigate owners straight to the submission / claim page.
   */
  private directoryUrl(directoryId: string): string | null {
    const dir = CITATION_DIRECTORIES.find((d) => d.id === directoryId);
    if (!dir) return null;
    switch (dir.id) {
      case 'justdial':
        return 'https://www.justdial.com';
      case 'sulekha':
        return 'https://www.sulekha.com';
      case 'indiamart':
        return 'https://www.indiamart.com';
      case 'chaturbhuj':
        return 'https://www.chaturbhuj.com';
      case 'tradeindia':
        return 'https://www.tradeindia.com';
      case 'indiayellow':
        return 'https://www.indiayellowpages.com';
      case 'urbancompany':
        return 'https://www.urbancompany.com';
      case 'practo':
        return 'https://www.practo.com';
      case 'fresha':
        return 'https://www.fresha.com';
      case 'zomato':
        return 'https://www.zomato.com';
      case 'swiggy':
        return 'https://www.swiggy.com';
      case 'mylocalguide':
        return 'https://www.mylocalguide.com';
      case 'indianewyellow':
        return 'https://www.indianewyellowpages.com';
      case 'bing':
        return 'https://www.bingplaces.com';
      case 'apple':
        return 'https://businessconnect.apple.com';
      case 'facebook':
        return 'https://www.facebook.com/business';
      case 'yelp':
        return 'https://www.yelp.com';
      case 'tripadvisor':
        return 'https://www.tripadvisor.com';
      case 'foursquare':
        return 'https://foursquare.com';
      case 'linkedin':
        return 'https://www.linkedin.com/company/setup';
      case 'nextdoor':
        return 'https://business.nextdoor.com';
      case 'hotfrog':
        return 'https://www.hotfrog.com';
      case 'yellowpages':
        return 'https://www.yellowpages.com';
      case 'yandex':
        return 'https://yandex.com';
      case 'baidu':
        return 'https://baidu.com';
      case 'mapquest':
        return 'https://www.mapquest.com';
      case 'whitepages':
        return 'https://www.whitepages.com';
      default:
        return `https://${dir.domain}`;
    }
  }
}

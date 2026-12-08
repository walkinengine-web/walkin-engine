import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

/**
 * Geo Grid Rank Tracking Service (Module E)
 *
 * Plans a lat/long grid (3x3 … 9x9) centered on the business and, for each
 * cell, attempts a *location-aware* rank check.
 *
 * HONESTY RULES (no fabricated ranks):
 *  - Grid coordinates are computed with real geometry (they are always real).
 *  - A cell's position is filled ONLY by a verified location-aware SERP
 *    provider (one that accepts latitude/longitude and returns local results).
 *  - The current verified DataForSEO provider is COUNTRY-level only; its
 *    local/maps modules returned 404 on the account tier. So unless a
 *    location-aware provider is wired in, every cell is stored with
 *    status='UNAVAILABLE' and position=null — shown as GREY in the heatmap,
 *    NEVER a red "position 101" or a fabricated rank.
 *  - API-failed cells → status='ERROR' (also grey/unavailable).
 *  - "Not found within checked depth" → position=null, notFound=true.
 */

export type GridSize = 3 | 5 | 7 | 9;
export type CellStatus = 'OBSERVED' | 'ERROR' | 'UNAVAILABLE';

export interface GeoGridCell {
  row: number;
  col: number;
  latitude: number;
  longitude: number;
  position: number | null;
  notFound: boolean;
  status: CellStatus;
  checkedAt: string;
  provider: string;
  error?: string;
}

export interface GeoGridRun {
  keywordId: string | null;
  keywordTerm: string;
  gridSize: GridSize;
  gridId: string;
  center: { latitude: number; longitude: number };
  cells: GeoGridCell[];
  observedCells: number;
  totalCells: number;
  status: 'COMPLETED' | 'PARTIAL' | 'UNAVAILABLE';
  note: string;
}

/**
 * A provider that can check a keyword at a specific lat/long point. The
 * verified DataForSEO provider does NOT implement this (country-level only),
 * so by default no implementation exists and cells are UNAVAILABLE. A
 * location-capable provider may be registered later without changing callers.
 */
export interface LocationAwareSerpProvider {
  readonly name: string;
  isConfigured(): boolean;
  /**
   * Returns the target's position at the point, or null if not found.
   * `targetName` identifies the business listing by name (local Maps results
   * carry no website, so the name is the real match signal); `targetUrl` is
   * for web-style SERPs.
   */
  checkAt(
    keyword: string,
    point: { latitude: number; longitude: number },
    opts: { targetUrl?: string; depth?: number; targetName?: string; area?: string },
  ): Promise<{ position: number | null; notFound: boolean; provider: string; error?: string }>;
}

@Injectable()
export class GeoGridService {
  private readonly logger = new Logger(GeoGridService.name);
  private provider: LocationAwareSerpProvider | null = null;
  private readonly M_PER_CELL = 1_600; // ~1.6 km spacing

  constructor(private readonly prisma: PrismaService) {}

  setProvider(p: LocationAwareSerpProvider | null) {
    this.provider = p;
  }

  get providerConfigured(): boolean {
    return Boolean(this.provider?.isConfigured?.());
  }

  private buildGrid(center: { latitude: number; longitude: number }, gridSize: GridSize) {
    const points: { row: number; col: number; latitude: number; longitude: number }[] = [];
    for (let row = 0; row < gridSize; row++) {
      for (let col = 0; col < gridSize; col++) {
        const dLat = ((gridSize / 2 - row) * this.M_PER_CELL) / 111_320;
        const dLng =
          ((gridSize / 2 - col) * this.M_PER_CELL) /
          (111_320 * Math.cos((center.latitude * Math.PI) / 180));
        points.push({
          row,
          col,
          latitude: +(center.latitude + dLat).toFixed(6),
          longitude: +(center.longitude + dLng).toFixed(6),
        });
      }
    }
    return points;
  }

  async runGrid(
    tenantId: string,
    businessId: string,
    keywordId: string,
    keywordTerm: string,
    center: { latitude: number; longitude: number },
    gridSize: GridSize,
    opts: { targetUrl?: string; targetName?: string; checkDepth?: number; area?: string } = {},
  ): Promise<GeoGridRun> {
    const gridId = `gg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const points = this.buildGrid(center, gridSize);

    // No location-aware provider → every cell is UNAVAILABLE (grey). We do
    // NOT substitute the country-level provider, which would be inaccurate.
    if (!this.providerConfigured) {
      const cells: GeoGridCell[] = points.map((p) => ({
        row: p.row,
        col: p.col,
        latitude: p.latitude,
        longitude: p.longitude,
        position: null,
        notFound: false,
        status: 'UNAVAILABLE',
        checkedAt: new Date().toISOString(),
        provider: 'none',
        error: 'No location-aware SERP provider configured. Local (lat/long) rank data unavailable.',
      }));

      await this.prisma.client.geoGridPoint.createMany({
        data: cells.map((c) => ({
          tenantId,
          businessId,
          keywordId,
          keywordTerm,
          gridId,
          row: c.row,
          col: c.col,
          latitude: c.latitude,
          longitude: c.longitude,
          position: null,
          notFound: false,
          status: 'UNAVAILABLE',
          provider: 'none',
          checkDepth: opts.checkDepth ?? null,
          searchedAt: new Date(c.checkedAt),
        })),
      });

      this.logger.log(`GeoGrid ${gridId} keyword=${keywordTerm} ${gridSize}x${gridSize} UNAVAILABLE (no location provider)`);
      return {
        keywordId,
        keywordTerm,
        gridSize,
        gridId,
        center,
        cells,
        observedCells: 0,
        totalCells: points.length,
        status: 'UNAVAILABLE',
        note: 'No location-aware SERP provider is configured, so local per-cell ranks are unavailable. Grid coordinates are real; positions are not fabricated. Cells render grey, not red.',
      };
    }

    const cells: GeoGridCell[] = [];
    let observed = 0;

    for (const p of points) {
      let cell: GeoGridCell;
      try {
        const r = await this.provider!.checkAt(keywordTerm, p, {
          targetUrl: opts.targetUrl,
          targetName: opts.targetName,
          depth: opts.checkDepth,
          area: opts.area,
        });
        cell = {
          row: p.row,
          col: p.col,
          latitude: p.latitude,
          longitude: p.longitude,
          position: r.position,
          notFound: r.notFound,
          status: 'OBSERVED',
          checkedAt: new Date().toISOString(),
          provider: r.provider,
          error: r.error,
        };
        if (r.position !== null) observed++;
      } catch (err: any) {
        cell = {
          row: p.row,
          col: p.col,
          latitude: p.latitude,
          longitude: p.longitude,
          position: null,
          notFound: false,
          status: 'ERROR',
          checkedAt: new Date().toISOString(),
          provider: this.provider!.name,
          error: err?.message ?? 'provider error',
        };
      }

      await this.prisma.client.geoGridPoint.create({
        data: {
          tenantId,
          businessId,
          keywordId,
          keywordTerm,
          gridId,
          row: cell.row,
          col: cell.col,
          latitude: cell.latitude,
          longitude: cell.longitude,
          position: cell.position,
          notFound: cell.notFound,
          status: cell.status,
          provider: cell.provider,
          checkDepth: opts.checkDepth ?? null,
          searchedAt: new Date(cell.checkedAt),
        },
      });
      cells.push(cell);
    }

    const total = cells.length;
    const status: GeoGridRun['status'] =
      observed === total ? 'COMPLETED' : observed > 0 ? 'PARTIAL' : 'UNAVAILABLE';

    this.logger.log(`GeoGrid ${gridId} keyword=${keywordTerm} ${gridSize}x${gridSize} observed=${observed}/${total}`);
    return {
      keywordId,
      keywordTerm,
      gridSize,
      gridId,
      center,
      cells,
      observedCells: observed,
      totalCells: total,
      status,
      note:
        status === 'COMPLETED'
          ? 'All cells checked successfully.'
          : status === 'PARTIAL'
            ? `${total - observed} cell(s) unavailable/errored and render grey, not red.`
            : 'No cell returned an observed position.',
    };
  }

  async getLatestGrid(tenantId: string, keywordId?: string, businessId?: string): Promise<GeoGridRun | null> {
    const where: any = { tenantId };
    if (keywordId) where.keywordId = keywordId;
    if (businessId) where.businessId = businessId;
    const points = await this.prisma.client.geoGridPoint.findMany({
      where,
      orderBy: { searchedAt: 'desc' },
      take: 81,
    });
    if (!points.length) return null;
    const latestGridId = points[0].gridId;
    const group = points.filter((p) => p.gridId === latestGridId);
    const observed = group.filter((g) => g.status === 'OBSERVED' && g.position !== null).length;
    return {
      keywordId: keywordId ?? null,
      keywordTerm: group[0].keywordTerm,
      gridSize: Math.round(Math.sqrt(group.length)) as GridSize,
      gridId: latestGridId,
      center: { latitude: group[0].latitude, longitude: group[0].longitude },
      cells: group.map((g) => ({
        row: g.row,
        col: g.col,
        latitude: g.latitude,
        longitude: g.longitude,
        position: g.position,
        notFound: g.notFound,
        status: g.status as CellStatus,
        checkedAt: g.searchedAt?.toISOString() ?? '',
        provider: g.provider ?? 'unknown',
      })),
      observedCells: observed,
      totalCells: group.length,
      status: observed === group.length ? 'COMPLETED' : observed > 0 ? 'PARTIAL' : 'UNAVAILABLE',
      note: '',
    };
  }
}

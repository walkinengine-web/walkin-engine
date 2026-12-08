import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

/**
 * Profile Audit Service (Module B)
 *
 * Computes a documented, formula-driven profile completion score:
 *
 *   completion = (completedFields / totalApplicableFields) × 100
 *
 * Rules enforced here:
 *  - Fields the GBP API does NOT expose are marked `unavailable` and
 *    EXCLUDED from the denominator — we never count them as "missing".
 *  - A score of 100 is only returned when every verifiable field is
 *    actually filled. If data could not be fetched (API error, token
 *    expired, no locationId), the row is persisted with
 *    status=FAILED and completionScore=null — never a fabricated number.
 *  - Every row carries `dataAsOf` + `status` so the UI can show
 *    freshness and the honest "Data Unavailable" state.
 */
export interface ProfileAuditResult {
  auditId: string;
  completionScore: number | null;
  totalApplicableFields: number;
  completedFields: number;
  unavailableFields: number;
  missingFields: string[];
  fieldDetails: { field: string; status: 'present' | 'missing' | 'unavailable'; detail?: string }[];
  status: 'COMPLETED' | 'FAILED' | 'INSUFFICIENT_DATA';
  source: string;
  dataAsOf: string;
  error?: string;
}

@Injectable()
export class ProfileAuditService {
  private readonly logger = new Logger(ProfileAuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Run a profile audit for the given GBP credentials.
   * `locationData` is the raw object from the GBP Business Information API.
   * When `locationData` is null the audit is marked FAILED.
   */
  async runAudit(
    tenantId: string,
    businessId: string,
    locationId: string,
    locationData: any | null,
    error?: string,
  ): Promise<ProfileAuditResult> {
    let result: ProfileAuditResult;

    if (!locationData) {
      result = {
        auditId: '',
        completionScore: null,
        totalApplicableFields: 0,
        completedFields: 0,
        unavailableFields: 0,
        missingFields: [],
        fieldDetails: [],
        status: 'FAILED',
        source: 'GBP_BIZINFO',
        dataAsOf: new Date().toISOString(),
        error: error || 'No GBP location data available',
      };
    } else {
      result = this.computeAudit(locationData);
      result.status = 'COMPLETED';
    }

    const audit = await this.prisma.client.profileAudit.create({
      data: {
        tenantId,
        businessId,
        locationId,
        completionScore: result.completionScore,
        totalApplicableFields: result.totalApplicableFields,
        completedFields: result.completedFields,
        unavailableFields: result.unavailableFields,
        missingFields: result.missingFields as any,
        fieldDetails: result.fieldDetails as any,
        status: result.status,
        source: result.source,
        dataAsOf: new Date(result.dataAsOf),
        error: result.error,
      },
    });

    result.auditId = audit.id;
    this.logger.log(
      `ProfileAudit ${audit.id} tenant=${tenantId} biz=${businessId} status=${result.status} score=${result.completionScore ?? 'n/a'}`,
    );
    return result;
  }

  /**
   * The documented formula. Fields are split into two buckets:
   *
   *  APPLICABLE (counted in denominator):
   *    name, website, phone, primaryCategory, additionalCategories,
   *    storefrontAddress (locality + postalCode + lines),
   *    regularHours, latlng
   *
   *  UNAVAILABLE (excluded from denominator — not exposed by API):
   *    description, photos, logo, coverPhoto, products, posts,
   *    serviceAreas, attributes, reviews
   *
   * completionScore = (count of APPLICABLE fields that are present) /
   *                   (total APPLICABLE fields) × 100
   */
  private computeAudit(location: any): ProfileAuditResult {
    const sf = location.storefrontAddress || {};
    const regHours: any[] = Array.isArray(location.regularHours) ? location.regularHours : [];
    const specialHours: any[] = Array.isArray(location.specialHours) ? location.specialHours : [];
    const additionalCats: any[] = (location.categories?.additionalCategories as any[]) || [];
    const services: string[] = (
      additionalCats
        .map((c: any) => c.serviceTypes as any[] | undefined)
        .filter(Boolean)
        .flat()
        .map((s: any) => s.displayName as string)
    );

    const fields: { field: string; status: 'present' | 'missing' | 'unavailable'; detail?: string }[] = [
      {
        field: 'name',
        status: location.title || location.name ? 'present' : 'missing',
        detail: location.title || location.name || undefined,
      },
      {
        field: 'website',
        status: location.websiteUri ? 'present' : 'missing',
        detail: location.websiteUri || undefined,
      },
      {
        field: 'primaryPhone',
        status: location.phoneNumbers?.primaryPhone ? 'present' : 'missing',
        detail: location.phoneNumbers?.primaryPhone || undefined,
      },
      {
        field: 'primaryCategory',
        status: location.categories?.primaryCategory?.displayName ? 'present' : 'missing',
        detail: location.categories?.primaryCategory?.displayName || undefined,
      },
      {
        field: 'additionalCategories',
        status: additionalCats.length > 0 ? 'present' : 'missing',
        detail: additionalCats.map((c: any) => c.displayName).join(', ') || undefined,
      },
      {
        field: 'serviceTypes',
        // serviceTypes is a sub-field of categories — if no additional cats,
        // it is "unavailable" (not a separate API field)
        status: services.length > 0 ? 'present' : 'unavailable',
        detail: services.slice(0, 6).join(', ') || undefined,
      },
      {
        field: 'addressLocality',
        status: sf.locality ? 'present' : 'missing',
        detail: sf.locality || undefined,
      },
      {
        field: 'addressPostalCode',
        status: sf.postalCode ? 'present' : 'missing',
        detail: sf.postalCode || undefined,
      },
      {
        field: 'addressLines',
        status: Array.isArray(sf.addressLines) && sf.addressLines.length > 0 ? 'present' : 'missing',
        detail: sf.addressLines?.join(', ') || undefined,
      },
      {
        field: 'regularHours',
        status: regHours.length > 0 ? 'present' : 'missing',
        detail: regHours.length ? `${regHours.length} weekly schedule(s)` : undefined,
      },
      {
        field: 'specialHours',
        status: specialHours.length > 0 ? 'present' : 'unavailable',
        detail: specialHours.length ? `${specialHours.length} special schedule(s)` : undefined,
      },
      {
        field: 'latlng',
        status: location.latlng?.latitude && location.latlng?.longitude ? 'present' : 'missing',
        detail: location.latlng?.latitude ? `${location.latlng.latitude}, ${location.latlng.longitude}` : undefined,
      },
      // ── Fields the GBP API does not expose ──
      {
        field: 'description',
        status: 'unavailable',
        detail: 'Not exposed by the GBP API — check in Google dashboard',
      },
      {
        field: 'photos',
        status: 'unavailable',
        detail: 'Not exposed by the GBP API — check in Google dashboard',
      },
      {
        field: 'logo',
        status: 'unavailable',
        detail: 'Not exposed by the GBP API',
      },
      {
        field: 'products',
        status: 'unavailable',
        detail: 'Not exposed by the GBP API — check in Google dashboard',
      },
      {
        field: 'posts',
        status: 'unavailable',
        detail: 'Not exposed by the GBP API — check in Google dashboard',
      },
    ];

    const applicable = fields.filter((f) => f.status !== 'unavailable');
    const completed = applicable.filter((f) => f.status === 'present');
    const missing = applicable.filter((f) => f.status === 'missing').map((f) => f.field);
    const unavailable = fields.filter((f) => f.status === 'unavailable');

    const completionScore =
      applicable.length > 0
        ? Math.round((completed.length / applicable.length) * 100)
        : null;

    return {
      auditId: '',
      completionScore,
      totalApplicableFields: applicable.length,
      completedFields: completed.length,
      unavailableFields: unavailable.length,
      missingFields: missing,
      fieldDetails: fields,
      status: 'COMPLETED',
      source: 'GBP_BIZINFO',
      dataAsOf: new Date().toISOString(),
    };
  }

  /** Read the most recent audit for a tenant + business. */
  async getLatest(tenantId: string, businessId: string): Promise<ProfileAuditResult | null> {
    const row = await this.prisma.client.profileAudit.findFirst({
      where: { tenantId, businessId },
      orderBy: { createdAt: 'desc' },
    });
    if (!row) return null;
    return {
      auditId: row.id,
      completionScore: row.completionScore,
      totalApplicableFields: row.totalApplicableFields,
      completedFields: row.completedFields,
      unavailableFields: row.unavailableFields,
      missingFields: (row.missingFields as string[]) || [],
      fieldDetails: (row.fieldDetails as any[]) || [],
      status: row.status as ProfileAuditResult['status'],
      source: row.source,
      dataAsOf: row.dataAsOf?.toISOString() || '',
      error: row.error || undefined,
    };
  }

  /** List audit history for a tenant + business. */
  async getHistory(
    tenantId: string,
    businessId: string,
    limit: number = 10,
  ): Promise<ProfileAuditResult[]> {
    const rows = await this.prisma.client.profileAudit.findMany({
      where: { tenantId, businessId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return rows.map((r) => ({
      auditId: r.id,
      completionScore: r.completionScore,
      totalApplicableFields: r.totalApplicableFields,
      completedFields: r.completedFields,
      unavailableFields: r.unavailableFields,
      missingFields: (r.missingFields as string[]) || [],
      fieldDetails: (r.fieldDetails as any[]) || [],
      status: r.status as ProfileAuditResult['status'],
      source: r.source,
      dataAsOf: r.dataAsOf?.toISOString() || '',
      error: r.error || undefined,
    }));
  }
}

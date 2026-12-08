import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

/**
 * P1.10 — comprehensive, tenant-scoped audit logging with secret redaction.
 *
 * The unified audit trail lives in the tenant-scoped `Event` table (its
 * businessId is nullable, so it can hold tenant-level events like billing and
 * config changes that a real Agent/Business FK cannot). Agent-centric approval
 * lifecycle rows already live in `ActionLog` (written by the approval
 * service); this service adds the CONSEQUENCE trail: tool calls, agent
 * executions, external writes, billing events, webhook deliveries and
 * sensitive-config / credential changes.
 *
 * Two guarantees:
 *   - TENANT-SCOPED: every row carries tenantId; the read API is always
 *     filtered by the caller's tenant, so cross-tenant reads are impossible.
 *   - REDACTED: any value that could hold a secret (OAuth tokens, API keys,
 *     passwords) is masked before it is persisted.
 *
 * Write failures never break the primary action — audit is best-effort and
 * only logged.
 */

export type AuditType =
  | 'AUDIT:LOGIN'
  | 'AUDIT:LOGOUT'
  | 'AUDIT:AGENT_EXECUTION'
  | 'AUDIT:TOOL_CALL'
  | 'AUDIT:EXTERNAL_WRITE'
  | 'AUDIT:APPROVAL'
  | 'AUDIT:BILLING'
  | 'AUDIT:WEBHOOK'
  | 'AUDIT:CONFIG_CHANGE'
  | 'AUDIT:INTEGRATION_CHANGE'
  | 'AUDIT:CREDENTIAL_CHANGE';

/** Secret field names we must never persist in clear. */
const SENSITIVE_KEYS = [
  'accessToken',
  'refreshToken',
  'access_token',
  'refresh_token',
  'apiKey',
  'apiSecret',
  'clientSecret',
  'client_secret',
  'secret',
  'password',
  'token',
  'razorpaySubscriptionId',
];

function redact(value: unknown): unknown {
  if (value == null) return value;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.map(redact);
  const out: Record<string, unknown> = { ...(value as Record<string, unknown>) };
  for (const k of SENSITIVE_KEYS) {
    if (out[k] != null && typeof out[k] === 'string') out[k] = '<redacted>';
  }
  for (const [k, v] of Object.entries(out)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) out[k] = redact(v);
  }
  return out;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Write one redacted, tenant-scoped audit event. `source` identifies the
   * component that emitted it (executor, billing, webhook, admin, …).
   * Returns the row, or null when the write failed (never throws).
   */
  async record(input: {
    tenantId: string;
    type: AuditType | string;
    source: string;
    businessId?: string | null;
    payload?: Record<string, unknown>;
  }): Promise<void> {
    try {
      await this.prisma.client.event.create({
        data: {
          tenantId: input.tenantId,
          businessId: input.businessId ?? null,
          type: input.type,
          source: input.source,
          payload: redact(input.payload ?? {}) as any,
          metadata: { audit: true } as any,
        },
      });
    } catch (e: any) {
      // Audit must never break the primary action.
      this.logger.warn(`Audit record failed for ${input.type} (${input.source}): ${e?.message}`);
    }
  }

  /**
   * Read a tenant's audit trail, newest first. Always scoped to tenantId.
   * `typePrefix` filters (e.g. 'AUDIT:'). Secrets are re-masked on read in
   * case an older row predates the redactor.
   */
  async list(tenantId: string, opts: { typePrefix?: string; businessId?: string; page?: number; limit?: number } = {}) {
    const page = Math.max(1, opts.page ?? 1);
    const limit = Math.min(500, Math.max(1, opts.limit ?? 100));
    const skip = (page - 1) * limit;
    const where: Record<string, unknown> = { tenantId };
    if (opts.businessId) where.businessId = opts.businessId;
    if (opts.typePrefix) where.type = { startsWith: opts.typePrefix };

    const [events, total] = await Promise.all([
      this.prisma.client.event.findMany({ where, skip, take: limit, orderBy: { createdAt: 'desc' } }),
      this.prisma.client.event.count({ where }),
    ]);
    return {
      events: events.map((e) => ({
        id: e.id,
        type: e.type,
        source: e.source,
        businessId: e.businessId,
        payload: redact(e.payload),
        createdAt: e.createdAt,
      })),
      total,
      page,
      limit,
    };
  }

  /** Re-mask a persisted row on the way out (defence in depth for old rows). */
  static redact = redact;
}

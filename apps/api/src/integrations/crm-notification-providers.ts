import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

/**
 * #7 — provider-independent CRM / notification seam.
 *
 * Two stable interfaces so a real provider (a CRM SaaS, Twilio/WhatsApp/email)
 * can be swapped in later by changing one DI binding — no tool code changes.
 * No provider invents credentials or picks a paid service: the defaults below
 * are *labeled mocks* that persist **real local rows** in our own tenant-scoped
 * tables and honestly report that no external delivery happened.
 */

// ── CRM ──────────────────────────────────────────────────────────────────────
export interface CrmLeadInput {
  name?: string;
  email?: string | null;
  phone?: string | null;
  source?: string;
  status?: string;
  notes?: string | null;
  tags?: unknown;
  customFields?: unknown;
}

export interface CrmResult {
  provider: string;
  /** A REAL external CRM system confirmed the write. Mock = always false. */
  live: boolean;
  /** A real row was written to our own crm_leads table (tenant-scoped). */
  persisted: boolean;
  externalId?: string | null;
  note: string;
}

export interface CrmProvider {
  readonly name: string;
  /** True only when a real external CRM provider is wired. The mock is false. */
  isConfigured(): boolean;
  upsertLead(tenantId: string, businessId: string | undefined, input: CrmLeadInput): Promise<CrmResult>;
}

// ── Notifications ─────────────────────────────────────────────────────────────
export interface NotificationInput {
  userId?: string;
  businessId?: string;
  channel?: string;
  type?: string;
  title?: string;
  message?: string;
}

export interface NotificationResult {
  provider: string;
  /** A REAL external channel actually delivered it. Mock = always false. */
  live: boolean;
  delivered: boolean;
  /** An in-app Notification row was persisted for a concrete recipient user. */
  persisted: boolean;
  externalId?: string | null;
  note: string;
}

export interface NotificationProvider {
  readonly name: string;
  /** True only when a real external channel provider is wired. The mock is false. */
  isConfigured(): boolean;
  send(tenantId: string, input: NotificationInput): Promise<NotificationResult>;
}

// ── Labeled mock implementations (default, no invented credentials) ─────────
@Injectable()
export class MockCrmProvider implements CrmProvider {
  readonly name = 'local-mock-crm';
  private readonly logger = new Logger(MockCrmProvider.name);

  constructor(private readonly prisma: PrismaService) {}

  isConfigured(): boolean {
    return false; // a real external CRM is not wired; this is the local fallback
  }

  async upsertLead(tenantId: string, businessId: string | undefined, input: CrmLeadInput): Promise<CrmResult> {
    const mockNote =
      'Lead stored locally by WalkIn (mock CRM — no external CRM provider configured). Connect a CRM provider to sync to your CRM of record.';
    if (!businessId) {
      // A lead must belong to a business (non-optional FK). If the agent
      // context carried no business we do NOT invent one — report it instead.
      return {
        provider: this.name,
        live: false,
        persisted: false,
        externalId: null,
        note: 'Lead not stored: this run had no business to attach it to (no external CRM delivery attempted).',
      };
    }
    try {
      const lead = await this.prisma.client.crmLead.create({
        data: {
          tenantId,
          businessId,
          name: input.name || 'Unnamed lead',
          email: input.email ?? null,
          phone: input.phone ?? null,
          source: input.source || 'AGENT',
          status: input.status || 'NEW',
          notes: input.notes ?? null,
          tags: (input.tags as unknown[]) ?? [],
          customFields: (input.customFields as Record<string, unknown>) ?? {},
        } as any,
      });
      return { provider: this.name, live: false, persisted: true, externalId: lead.id, note: mockNote };
    } catch (e: any) {
      // Honest: if the business record can't be bound, we do NOT pretend a CRM
      // write happened — report it and leave nothing behind.
      this.logger.warn(`MockCrm upsertLead not persisted for tenant ${tenantId}: ${e?.message ?? e}`);
      return {
        provider: this.name,
        live: false,
        persisted: false,
        externalId: null,
        note: 'Lead could not be stored for this business (record not found). No external CRM delivery attempted.',
      };
    }
  }
}

@Injectable()
export class MockNotificationProvider implements NotificationProvider {
  readonly name = 'local-mock-notification';
  private readonly logger = new Logger(MockNotificationProvider.name);

  constructor(private readonly prisma: PrismaService) {}

  isConfigured(): boolean {
    return false; // a real external channel is not wired; this is the local fallback
  }

  async send(tenantId: string, input: NotificationInput): Promise<NotificationResult> {
    // Labeled mock: we do NOT fabricate an external delivery. If a concrete
    // recipient user is supplied we persist an in-app row so the owner still
    // sees the event; otherwise we simply report the no-op honestly.
    if (input.userId) {
      try {
        const n = await this.prisma.client.notification.create({
          data: {
            tenantId,
            userId: input.userId,
            ...(input.businessId ? { businessId: input.businessId } : {}),
            type: (input.type || 'AGENT_MESSAGE').slice(0, 50),
            title: (input.title || input.message || 'Message').slice(0, 200),
            message: input.message || '',
            channel: (input.channel || 'IN_APP').slice(0, 20),
            status: 'PENDING',
          } as any,
        });
        return {
          provider: this.name,
          live: false,
          delivered: false,
          persisted: true,
          externalId: n.id,
          note: 'Mock delivery — no external channel configured. Event stored in-app for the recipient. Connect a channel provider (WhatsApp/email/SMS) to actually send.',
        };
      } catch (e: any) {
        this.logger.warn(`MockNotification send not persisted for tenant ${tenantId}: ${e?.message ?? e}`);
        return {
          provider: this.name,
          live: false,
          delivered: false,
          persisted: false,
          externalId: null,
          note: 'Mock delivery — no external channel configured, and the in-app event could not be stored (recipient not found). Nothing was sent.',
        };
      }
    }
    return {
      provider: this.name,
      live: false,
      delivered: false,
      persisted: false,
      externalId: null,
      note: 'Mock delivery — no external channel configured and no recipient user supplied, so nothing was sent or stored.',
    };
  }
}

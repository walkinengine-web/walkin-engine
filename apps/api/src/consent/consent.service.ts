import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

/**
 * B8 — customer consent + data-privacy surfaces.
 *
 * Consent is stored as an audit trail of `Event` rows (type CONSENT_*) — no
 * schema migration: the current state is the latest event, and the full
 * history is retained (privacy requirement: we can prove WHEN each consent
 * was given). Covers: ToS / privacy / pilot agreement acceptance, express
 * consent for automated GBP actions (Google policy requirement), marketing
 * opt-in, and third-party provider disclosures.
 */

export interface ConsentState {
  version: string;
  termsAcceptedAt: string | null;
  privacyAcceptedAt: string | null;
  pilotAgreementAcceptedAt: string | null;
  automatedActionsConsent: boolean;
  marketingOptIn: boolean;
  thirdPartyDisclosures: string[];
}

export const CONSENT_VERSION = '1.0';

export const CONSENT_EMPTY: ConsentState = {
  version: CONSENT_VERSION,
  termsAcceptedAt: null,
  privacyAcceptedAt: null,
  pilotAgreementAcceptedAt: null,
  automatedActionsConsent: false,
  marketingOptIn: false,
  thirdPartyDisclosures: [],
};

@Injectable()
export class ConsentService {
  constructor(private readonly prisma: PrismaService) {}

  /** Latest consent state for a tenant (empty if none recorded yet). */
  async current(tenantId: string): Promise<ConsentState> {
    const last = await this.prisma.client.event.findFirst({
      where: { tenantId, type: { in: ['CONSENT_GRANTED', 'CONSENT_UPDATED', 'CONSENT_OPT_OUT'] } },
      orderBy: { createdAt: 'desc' },
    });
    if (!last) return CONSENT_EMPTY;
    return { ...CONSENT_EMPTY, ...(last.payload as any) };
  }

  async history(tenantId: string) {
    return this.prisma.client.event.findMany({
      where: { tenantId, type: { in: ['CONSENT_GRANTED', 'CONSENT_UPDATED', 'CONSENT_OPT_OUT'] } },
      orderBy: { createdAt: 'asc' },
    });
  }

  /** Initial acceptance (onboarding). Records a full snapshot event. */
  async grant(tenantId: string, input: Partial<ConsentState>) {
    const state: ConsentState = {
      ...CONSENT_EMPTY,
      ...input,
      termsAcceptedAt: input.termsAcceptedAt || new Date().toISOString(),
      privacyAcceptedAt: input.privacyAcceptedAt || new Date().toISOString(),
      pilotAgreementAcceptedAt: input.pilotAgreementAcceptedAt || new Date().toISOString(),
    };
    return this.prisma.client.event.create({
      data: {
        tenantId,
        type: 'CONSENT_GRANTED',
        source: 'onboarding',
        payload: state as any,
      },
    });
  }

  /** Ongoing changes (opt-in/out, new disclosures). Merges over current state. */
  async update(tenantId: string, input: Partial<ConsentState>) {
    const base = await this.current(tenantId);
    if (!base.termsAcceptedAt) {
      throw new BadRequestException('No consent on record — complete onboarding first');
    }
    const merged: ConsentState = { ...base, ...input };
    const type =
      merged.automatedActionsConsent === false && base.automatedActionsConsent === true
        ? 'CONSENT_OPT_OUT'
        : 'CONSENT_UPDATED';
    return this.prisma.client.event.create({
      data: {
        tenantId,
        type,
        source: 'settings',
        payload: merged as any,
      },
    });
  }
}

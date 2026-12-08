import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../database/prisma.service';
import { CredentialCipher } from '../common/crypto/credential-cipher.service';

/**
 * GBP Raw Location Service (Module A — data collection)
 *
 * Fetches the RAW Google Business Profile location object (with an honest
 * readMask of fields the v1 API actually exposes). Used to feed the profile
 * audit and health score with REAL Google data.
 *
 * Honesty rules:
 *  - No connected GBP  → { connected:false, location:null } (not an error).
 *  - Token can't refresh → { connected:true, tokenError:true, location:null }.
 *  - Read-mask fetch fails → { connected:true, fetchError:true, location:null }.
 *  - Tokens are never logged.
 */

const GBP_BIZINFO = 'https://mybusinessbusinessinformation.googleapis.com/v1';
const OAUTH_TOKEN = 'https://oauth2.googleapis.com/token';

// Only fields the v1 Location schema exposes — an unknown field makes Google
// 400 the whole request. Kept identical to the verified gbp-report readMask.
const READ_MASK = 'name,title,websiteUri,phoneNumbers,storefrontAddress,categories,regularHours,specialHours,serviceArea,latlng';

export interface GbpLocationFetch {
  connected: boolean;
  tokenError?: boolean;
  fetchError?: boolean;
  locationId?: string | null;
  location: any | null;
  error?: string;
}

@Injectable()
export class GbpLocationService {
  private readonly logger = new Logger(GbpLocationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly cipher: CredentialCipher,
  ) {}

  async fetchRawLocation(tenantId: string, businessId?: string): Promise<GbpLocationFetch> {
    const integration = await this.findConnectedGbp(tenantId, businessId);
    if (!integration) {
      return { connected: false, location: null, error: 'No connected Google Business Profile for this tenant/business.' };
    }

    // P0.3 — decrypt stored OAuth secrets (idempotent + legacy-safe).
    const creds: Record<string, any> = this.cipher.decryptCredentials(integration.credentials as Record<string, any>);
    const locationId = String(creds.locationId || '');
    if (!locationId) {
      return { connected: true, location: null, error: 'GBP connected but no location was discovered during onboarding.' };
    }

    const token = await this.resolveAccessToken(creds, integration.id);
    if (!token) {
      return {
        connected: true,
        tokenError: true,
        location: null,
        locationId,
        error: 'Could not refresh the Google token. Reconnect your Google account to fetch live profile data.',
      };
    }

    try {
      const url = `${GBP_BIZINFO}/locations/${locationId}?readMask=${READ_MASK}`;
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) {
        const body = await res.text();
        this.logger.warn(`GBP location fetch ${res.status}: ${body.slice(0, 160)}`);
        return {
          connected: true,
          fetchError: true,
          location: null,
          locationId,
          error: `Google returned HTTP ${res.status} for this location. Data unavailable.`,
        };
      }
      const location = await res.json();
      this.logger.log(`Fetched raw GBP location ${locationId} for tenant ${tenantId}`);
      return { connected: true, location, locationId };
    } catch (e: any) {
      return {
        connected: true,
        fetchError: true,
        location: null,
        locationId,
        error: `Failed to reach Google: ${e?.message ?? e}`,
      };
    }
  }

  private async findConnectedGbp(tenantId: string, businessId?: string) {
    if (businessId) {
      const bound = await this.prisma.client.integration.findFirst({
        where: { tenantId, provider: 'GOOGLE_BUSINESS_PROFILE', businessId },
        orderBy: { createdAt: 'desc' },
      });
      if (bound && bound.status === 'CONNECTED') return bound;
    }
    return this.prisma.client.integration.findFirst({
      where: {
        tenantId,
        provider: 'GOOGLE_BUSINESS_PROFILE',
        status: 'CONNECTED',
        businessId: businessId ? undefined : null,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Refresh the access token from the stored refresh token and persist it. */
  private async resolveAccessToken(creds: Record<string, any>, integrationId: string): Promise<string | null> {
    const refreshToken = creds.refreshToken;
    const clientId = this.configService.get('GOOGLE_CLIENT_ID', '');
    const clientSecret = this.configService.get('GOOGLE_CLIENT_SECRET', '');

    if (!refreshToken || !clientId || !clientSecret) {
      return creds.accessToken ?? null;
    }

    try {
      const body = new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
      });
      const res = await fetch(OAUTH_TOKEN, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      });
      if (!res.ok) {
        const t = await res.text();
        this.logger.warn(`GBP token refresh ${res.status}: ${t.slice(0, 120)}`);
        return creds.accessToken ?? null;
      }
      const data: any = await res.json();
      if (!data.access_token) return creds.accessToken ?? null;

      // Persist the rotated access token re-encrypted (idempotent envelope).
      await this.prisma.client.integration.update({
        where: { id: integrationId },
        data: {
          credentials: this.cipher.encryptCredentials({
            ...creds,
            accessToken: data.access_token,
            expiresAt: data.expires_in ? new Date(Date.now() + data.expires_in * 1000).toISOString() : null,
          }) as any,
        },
      });

      return data.access_token;
    } catch (e: any) {
      this.logger.warn(`GBP token refresh failed: ${e?.message ?? e}`);
      return creds.accessToken ?? null;
    }
  }
}

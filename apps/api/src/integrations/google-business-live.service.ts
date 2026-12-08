import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { PrismaService } from '../database/prisma.service';
import { ApiResponseBuilder } from '../common/utils/api-response';
import { GbpReportService, GbpReport } from '../gbpreport/gbp-report.service';
import { CredentialCipher } from '../common/crypto/credential-cipher.service';

/**
 * Pulls LIVE Google Business Profile data for the dashboard. The owner's token
 * is refreshed on demand (the stored access token expires in ~1h), then the real
 * v1 GBP endpoints are queried:
 *
 *   - business info        mybusinessbusinessinformation.googleapis.com/v1/locations/{loc}
 *   - performance metrics  businessprofileperformance.googleapis.com/v1/locations/{loc}:fetchMultiDailyMetricsTimeSeries
 *   - account locations    mybusinessaccountmanagement.googleapis.com/v1/accounts/{acc}/locations
 *
 * Reviews/rating are not exposed by any of the Google Business APIs enabled for
 * this project (the legacy review host is retired), so the result states that
 * honestly instead of returning an error.
 */
@Injectable()
export class GoogleBusinessLiveService {
  private readonly logger = new Logger(GoogleBusinessLiveService.name);

  private readonly perfBase = 'https://businessprofileperformance.googleapis.com/v1';
  private readonly bizInfoBase = 'https://mybusinessbusinessinformation.googleapis.com/v1';
  private readonly accountMgmtBase = 'https://mybusinessaccountmanagement.googleapis.com/v1';
  private readonly tokenUrl = 'https://oauth2.googleapis.com/token';

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly gbpReportService: GbpReportService,
    private readonly cipher: CredentialCipher,
  ) {}

  async getLiveData(tenantId: string, businessId?: string) {
    const integration = await this.findConnectedGbp(tenantId, businessId);
    if (!integration) {
      return ApiResponseBuilder.success({
        connected: false,
        reason: 'NO_GBP',
        note: 'No Google Business Profile is connected for this account yet.',
      });
    }

    // P0.3 — decrypt stored secrets once; the decrypted object is what the
    // token refresh + API calls use (locationId/accountId/scope are plaintext).
    const creds: Record<string, any> = this.cipher.decryptCredentials(integration.credentials as Record<string, any>);
    const locationId = String(creds.locationId || '');
    const accountId = String(creds.accountId || '');

    const accessToken = await this.refreshAccessToken(creds, integration.id);
    if (!accessToken) {
      return ApiResponseBuilder.success({
        connected: true,
        account: { accountId, locationId, locationName: creds.locationName ?? null, googleEmail: creds.googleEmail ?? null },
        error: 'TOKEN_UNAVAILABLE',
        note: 'Google credentials are connected but the token could not be refreshed. Reconnect your Google account.',
      });
    }

    const [businessInfo, performance, accountLocations, report] = await Promise.all([
      this.fetchBusinessInfo(accessToken, locationId),
      this.fetchPerformance(accessToken, locationId),
      this.fetchAccountLocations(accessToken, accountId),
      this.buildReportSafely(creds, accessToken),
    ]);

    return ApiResponseBuilder.success({
      connected: true,
      account: {
        accountId,
        locationId,
        locationName: creds.locationName ?? businessInfo?.title ?? null,
        googleEmail: creds.googleEmail ?? null,
      },
      businessInfo,
      performance,
      accountLocations,
      report,
      reviews: {
        supported: false,
        note: 'Review text and ratings are not exposed by the Google Business APIs enabled for this project, so we cannot list them here.',
      },
    });
  }

  /** Run the enriched report generator, never letting it take the dashboard down. */
  private async buildReportSafely(creds: Record<string, any>, accessToken?: string): Promise<GbpReport | null> {
    try {
      const reportCreds = accessToken ? { ...creds, accessToken } : creds;
      return await this.gbpReportService.generateReport(reportCreds);
    } catch (e: any) {
      this.logger.warn(`GBP report generation failed: ${e?.message ?? e}`);
      return null;
    }
  }

  private async findConnectedGbp(tenantId: string, businessId?: string) {
    // Prefer a GBP integration bound to this business, then any tenant-level one.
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
  private async refreshAccessToken(creds: Record<string, any>, integrationId: string): Promise<string | null> {
    const refreshToken = creds.refreshToken;
    const clientId = this.configService.get('GOOGLE_CLIENT_ID', '');
    const clientSecret = this.configService.get('GOOGLE_CLIENT_SECRET', '');

    if (!refreshToken || !clientId || !clientSecret) {
      return creds.accessToken ?? null;
    }

    try {
      const res = await axios.post(
        this.tokenUrl,
        new URLSearchParams({
          grant_type: 'refresh_token',
          client_id: clientId,
          client_secret: clientSecret,
          refresh_token: refreshToken,
        }).toString(),
        { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, timeout: 15000 },
      );
      const accessToken: string | undefined = res.data?.access_token;
      if (!accessToken) throw new Error('no access_token returned');

      // Persist the rotated access token re-encrypted (idempotent envelope).
      await this.prisma.client.integration.update({
        where: { id: integrationId },
        data: {
          credentials: this.cipher.encryptCredentials({
            ...creds,
            accessToken,
            expiresAt: res.data.expires_in ? new Date(Date.now() + res.data.expires_in * 1000).toISOString() : null,
          }) as any,
        },
      });

      return accessToken;
    } catch (e: any) {
      this.logger.warn(`GBP token refresh failed: ${e.message} — falling back to stored token`);
      return creds.accessToken ?? null;
    }
  }

  private async fetchBusinessInfo(accessToken: string, locationId: string) {
    if (!locationId) return null;
    try {
      // Only fields the v1 Location schema actually exposes — an unknown field in
      // the readMask makes Google 400 the whole request.
      const readMask = ['title', 'name', 'websiteUri', 'phoneNumbers', 'storefrontAddress', 'categories', 'regularHours', 'latlng'].join(',');
      const res = await axios.get(
        `${this.bizInfoBase}/locations/${locationId}`,
        { headers: { Authorization: `Bearer ${accessToken}` }, params: { readMask }, timeout: 15000 },
      );
      const d = res.data || {};
      const primary = d.categories?.primaryCategory;
      return {
        title: d.title ?? null,
        website: d.websiteUri ?? null,
        phone: d.phoneNumbers?.primaryPhone ?? null,
        category: primary?.displayName ?? primary?.name?.replace('categories/gcid:', '') ?? null,
        address: this.formatAddress(d.storefrontAddress),
      };
    } catch (e: any) {
      this.logger.warn(`GBP business info fetch failed: ${e.message}`);
      return null;
    }
  }

  private formatAddress(addr: any): string | null {
    if (!addr) return null;
    const lines: string[] = (addr.addressLines ?? []).slice(0, 2);
    if (addr.locality) lines.push(addr.locality);
    if (addr.postalCode) lines.push(addr.postalCode);
    const s = lines.filter(Boolean).join(', ');
    return s || null;
  }

  private async fetchPerformance(accessToken: string, locationId: string) {
    if (!locationId) return null;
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
      'BUSINESS_CONVERSATIONS',
      'BUSINESS_DIRECTION_REQUESTS',
    ];
    const q = metrics.map((m) => `dailyMetrics=${m}`).join('&');

    try {
      const res = await axios.get(
        `${this.perfBase}/locations/${locationId}:fetchMultiDailyMetricsTimeSeries?${q}&${range}`,
        { headers: { Authorization: `Bearer ${accessToken}` }, timeout: 20000 },
      );

      const seriesList: any[] = res.data?.multiDailyMetricTimeSeries ?? [];
      const byMetric: Record<string, Array<{ date: string; value: number }>> = {};
      for (const page of seriesList) {
        for (const entry of page.dailyMetricTimeSeries ?? []) {
          const key = entry.dailyMetric;
          byMetric[key] = (entry.timeSeries?.datedValues ?? [])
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
        conversations: sum(byMetric.BUSINESS_CONVERSATIONS),
        directionRequests: sum(byMetric.BUSINESS_DIRECTION_REQUESTS),
      };

      return { rangeDays: days, totals, byMetric };
    } catch (e: any) {
      this.logger.warn(`GBP performance fetch failed: ${e.message}`);
      return null;
    }
  }

  private async fetchAccountLocations(accessToken: string, accountId: string) {
    if (!accountId) return [];
    try {
      const res = await axios.get(
        `${this.accountMgmtBase}/accounts/${accountId}/locations`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          params: { readMask: 'title,name' },
          timeout: 15000,
        },
      );
      return (res.data?.locations ?? []).map((l: any) => ({
        name: l.name?.split('/').pop() ?? null,
        title: l.title ?? null,
      }));
    } catch (e: any) {
      this.logger.warn(`GBP account locations fetch failed: ${e.message}`);
      return [];
    }
  }

  /**
   * Onboarding screen 3 — list the authorized Google accounts + their
   * locations so the owner can pick which location WalkIn manages. Honest
   * failures: unconnected → NO_GBP; token failure → TOKEN_UNAVAILABLE (never
   * "connected" without proof); discovery errors are surfaced, not invented.
   */
  async listLocations(tenantId: string, businessId?: string) {
    const integration = await this.findConnectedGbp(tenantId, businessId);
    if (!integration) {
      return ApiResponseBuilder.success({
        connected: false,
        reason: 'NO_GBP',
        note: 'Connect your Google Business Profile first (OAuth required). No accounts or locations can be listed.',
        accounts: [],
        locations: [],
      });
    }

    const creds: Record<string, any> = this.cipher.decryptCredentials(integration.credentials as Record<string, any>);
    const accessToken = await this.refreshAccessToken(creds, integration.id);
    if (!accessToken) {
      return ApiResponseBuilder.success({
        connected: true,
        reason: 'TOKEN_UNAVAILABLE',
        note: 'Connected, but the Google token could not be refreshed. Reconnect the Google account to list locations.',
        accounts: [],
        locations: [],
      });
    }

    // Accounts (the authorized MyBusiness account(s)).
    let accounts: Array<{ accountId: string; name: string | null }> = [];
    let accountError: string | null = null;
    try {
      const accountsRes = await axios.get(`${this.accountMgmtBase}/accounts`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        timeout: 15000,
      });
      accounts = ((accountsRes.data && accountsRes.data.accounts) || []).map((a: any) => ({
        accountId: String(a.accountId || a.name || a.resourceName || '').split('/').pop() || null,
        name: a.displayName || null,
      }));
    } catch (e: any) {
      accountError = `accounts: HTTP ${e.response?.status ?? 'network'} — ${e.message}`;
    }

    // Locations for the first/known account.
    const accountId = creds.accountId || accounts[0]?.accountId;
    let locations: Array<{ locationId: string; title: string | null }> = [];
    let locationError: string | null = null;
    if (accountId) {
      try {
        const locRes = await axios.get(
          `${this.accountMgmtBase}/accounts/${encodeURIComponent(accountId)}/locations`,
          { headers: { Authorization: `Bearer ${accessToken}` }, params: { readMask: 'title,name' }, timeout: 15000 },
        );
        locations = ((locRes.data && locRes.data.locations) || []).map((l: any) => ({
          locationId: String(l.name || l.locationId || l.resourceName || '').split('/').pop() || null,
          title: l.title ?? null,
        }));
      } catch (e: any) {
        locationError = `locations: HTTP ${e.response?.status ?? 'network'} — ${e.message}`;
      }
    }

    return ApiResponseBuilder.success({
      connected: true,
      reason: null,
      googleEmail: creds.googleEmail ?? null,
      accounts: accounts.length ? accounts : null,
      accountError,
      locations: locations.length ? locations : null,
      locationError,
      note:
        locations.length > 0
          ? 'Select the location WalkIn should manage. Its ID is stored on the business and used by all GBP reads/writes.'
          : 'Locations could not be listed (see locationError). Connect or reconnect Google, or choose to continue without GBP.',
    });
  }

  /**
   * Bind a specific location to the tenant's business (onboarding location
   * selection). Persists the chosen locationId + account on the integration
   * credentials and the business row, then enables GBP sync.
   */
  async selectLocation(tenantId: string, businessId: string, locationId: string, accountId?: string) {
    const integration = await this.findConnectedGbp(tenantId, businessId);
    if (!integration) {
      return ApiResponseBuilder.success({
        connected: false,
        reason: 'NO_GBP',
        note: 'No Google Business Profile connected yet — location selection happens after the OAuth connect.',
      });
    }
    const creds: Record<string, any> = this.cipher.decryptCredentials(integration.credentials as Record<string, any>);
    const updated: Record<string, any> = {
      ...creds,
      locationId: String(locationId),
      ...(accountId ? { accountId: String(accountId) } : {}),
      locationSelectedAt: new Date().toISOString(),
    };
    await this.prisma.client.integration.update({
      where: { id: integration.id },
      data: { credentials: this.cipher.encryptCredentials(updated) as any },
    });

    const business = await this.prisma.client.business.findFirst({ where: { id: businessId, tenantId } });
    if (business) {
      await this.prisma.client.business.update({
        where: { id: businessId },
        data: {
          gbpLocationId: String(locationId),
          ...(accountId ? { gbpAccountName: String(accountId) } : {}),
          gbpConnectedAt: new Date(),
          gbpSyncEnabled: true,
        },
      });
    }

    return ApiResponseBuilder.success(
      { bound: true, locationId: String(locationId), accountId: accountId || null },
      'Google location selected for this business',
    );
  }
}

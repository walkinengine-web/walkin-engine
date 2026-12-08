import { Injectable, Logger, BadRequestException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { AutopilotService } from '../autopilot/autopilot.service';
import { CredentialCipher } from '../common/crypto/credential-cipher.service';
import { AuditService } from '../audit/audit.service';
import axios from 'axios';
import jwt from 'jsonwebtoken';

/**
 * B10 — Google third-party compliance gate.
 *
 * Google's My Business policy forbids a provider from proxying many
 * end-clients' GBP access through one shared API project. A shared OAuth
 * client is only defensible as a *disclosed, customer-authorized* connection;
 * for PAID tenants it is blocked by default unless the operator explicitly
 * opts in with GOOGLE_GBP_SHARED_PROJECT_OPT_IN=true (i.e., they accept the
 * disclosed interim posture or have moved to per-client projects). Paid
 * tenants without the flag get 403, not a silent proxy.
 */
const PAID_PLANS = ['STARTER', 'GROWTH', 'SCALE', 'ENTERPRISE'];

export async function assertGbpConnectCompliance(prisma: PrismaService, tenantId: string, source: string) {
  const optIn = process.env.GOOGLE_GBP_SHARED_PROJECT_OPT_IN === 'true';
  const tenant = await prisma.client.tenant.findUnique({ where: { id: tenantId } });
  const paid = !!tenant && PAID_PLANS.includes(tenant.plan);
  if (paid && !optIn) {
    throw new ForbiddenException(
      'GBP_CONNECT_BLOCKED: Google\'s third-party policy forbids proxying all end-clients through a shared API project. ' +
      'For paid plans, connect with a per-client Google project/OAuth (or set GOOGLE_GBP_SHARED_PROJECT_OPT_IN=true ' +
      'only under the documented disclosed read-only interim — see INTEGRATION_COMPLIANCE_REPORT.md). ' +
      `[source=${source}]`,
    );
  }
}

// Real "connect with Gmail" flow. The owner signs in with their own Google
// account; we get an OAuth token, discover their MyBusiness account/location,
// and persist it where the growth agents read it (Integration.credentials).
// The owner never enters keys or secrets — they only pick their Google account.
@Injectable()
export class GoogleOauthService {
  private readonly logger = new Logger(GoogleOauthService.name);

  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly redirectUri: string;
  private readonly tokenUrl = 'https://oauth2.googleapis.com/token';
  private readonly userInfoUrl = 'https://www.googleapis.com/oauth2/v3/userinfo';
  // The legacy mybusiness.googleapis.com/v4 endpoints were retired — they now
  // return a Google "robot 404" HTML page on every path, so discovery always
  // failed (and was swallowed into NO_BUSINESS). The live v1 API family:
  private readonly accountManagementBase = 'https://mybusinessaccountmanagement.googleapis.com/v1';
  private readonly scope = [
    'openid',
    'email',
    'profile',
    'https://www.googleapis.com/auth/business.manage',
  ].join(' ');

  constructor(
    private readonly prisma: PrismaService,
    private readonly autopilot: AutopilotService,
    private readonly cipher: CredentialCipher,
    private readonly audit?: AuditService,
  ) {
    this.clientId = process.env.GOOGLE_CLIENT_ID || '';
    this.clientSecret = process.env.GOOGLE_CLIENT_SECRET || '';
    this.redirectUri = process.env.GOOGLE_REDIRECT_URI || '';
  }

  private get authSecret() {
    return process.env.AUTH_SECRET || 'walkin-engine-secret-key-change-in-production';
  }

  /**
   * Build the Google consent URL for a signed-in owner. The `state` is a
   * short-lived JWT that binds this flow to the owner's user/tenant/business,
   * so a stray code from someone else's browser can't be attached to the
   * wrong account.
   */
  async beginConnect(tenantId: string, businessId: string | null, userId: string, returnTo?: string) {
    // B10 — shared-project proxy is blocked for paid tenants unless explicitly
    // opted in (see assertGbpConnectCompliance). Free/trial may use the
    // disclosed interim posture.
    await assertGbpConnectCompliance(this.prisma, tenantId, 'beginConnect');

    const state = jwt.sign(
      {
        sub: userId,
        tenantId,
        businessId: businessId ?? null,
        returnTo: returnTo ?? null,
        p: 'google-gbp',
      },
      this.authSecret,
      { expiresIn: '10m' },
    );

    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: this.scope,
      state,
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'true',
    });

    return { url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}` };
  }

  /**
   * Google's redirect target. Exchanges the auth code for tokens, discovers the
   * MyBusiness account + location, and stores everything for the agents.
   * Returns the frontend URL to send the browser back to.
   */
  async handleCallback(code: string, state: string, reasonOnFail?: string) {
    const appUrl = process.env.APP_URL || 'http://localhost:3000';
    const failUrl = (reason: string) => `${appUrl}/integrations?google=failed&reason=${encodeURIComponent(reason)}`;

    let payload: any;
    try {
      payload = jwt.verify(state, this.authSecret) as any;
    } catch {
      this.logger.warn('Google callback: state token invalid/expired');
      return failUrl(reasonOnFail || 'state');
    }

    const { tenantId, businessId } = payload;

    if (!code) {
      this.logger.log(`Google callback: no code for tenant=${tenantId} (denied or skipped)`);
      return failUrl(reasonOnFail || 'denied');
    }

    // B10 — defense-in-depth: even a state token minted before the gate
    // existed cannot complete a paid proxy connection without the opt-in.
    try {
      await assertGbpConnectCompliance(this.prisma, tenantId, 'handleCallback');
    } catch (e: any) {
      this.logger.warn(`Google callback blocked by B10 compliance gate: ${e.message}`);
      return failUrl('gbp_connect_blocked');
    }

    try {
      const tokens = await this.exchangeCodeForTokens(code);
      const profile = await this.fetchProfile(tokens.access_token);
      const discovery = await this.discoverBusiness(tokens.access_token);

      const credentials: Record<string, any> = {
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token || null,
        expiresAt: tokens.expires_in ? new Date(Date.now() + tokens.expires_in * 1000).toISOString() : null,
        googleUserId: profile.sub || null,
        googleEmail: profile.email || null,
        scope: this.scope,
        ...discovery,
      };

      // Honest status:
      //   CONNECTED     — found a real account/location.
      //   NO_BUSINESS  — token is fine, this Google login has no MyBusiness listing.
      //   SCOPE_MISSING— the sensitive business.manage scope wasn't granted (403),
      //                  so discovery can't even run. Usually a Testing-mode OAuth
      //                  client whose account isn't a registered test user.
      const hasBusiness = Boolean(discovery.accountId || discovery.locationId);
      let status: 'CONNECTED' | 'NO_BUSINESS' | 'SCOPE_MISSING';
      if (hasBusiness) {
        status = 'CONNECTED';
      } else if (discovery.discoveryError && /403|PERMISSION_DENIED/.test(discovery.discoveryError)) {
        status = 'SCOPE_MISSING';
      } else {
        status = 'NO_BUSINESS';
      }
      const name = discovery.locationName || profile.email || 'Google Business Profile';

      await this.persistIntegration(tenantId, businessId ?? null, name, credentials, status);
      await this.persistOAuthCredential(tenantId, businessId ?? null, tokens, profile);

      // Autopilot: the moment a GBP is connected and the plan is active, kick off
      // the agents' first pass on their own — no human has to trigger anything.
      if (hasBusiness) {
        try {
          const kick = await this.autopilot.startForBusiness(tenantId, businessId ?? null, 'gbp_connected');
          if (kick.enqueued > 0) {
            this.logger.log(`Autopilot kicked off ${kick.enqueued} agent run(s) for tenant=${tenantId}`);
          }
        } catch (e: any) {
          // Kickoff is best-effort: it must never break the OAuth callback itself.
          this.logger.warn(`Autopilot kickoff failed (non-fatal): ${e.message}`);
        }
      }

      this.logger.log(
        `Google GBP ${status.toLowerCase()} for tenant=${tenantId} business=${businessId ?? 'n/a'} (account=${discovery.accountId ?? 'none'})`,
      );

      // Always hand the browser back to a page that knows the outcome, so the
      // owner sees "connected" vs "no Google Business Profile on this account".
      const flag = hasBusiness ? 'connected' : status === 'SCOPE_MISSING' ? 'scope_missing' : 'no_profile';
      const base = payload.returnTo && payload.returnTo.startsWith('/') ? payload.returnTo : '/integrations';
      return `${appUrl}${base}${base.includes('?') ? '&' : '?'}google=${flag}`;
    } catch (e: any) {
      this.logger.error(`Google callback failed: ${e.message}`);
      return `${appUrl}/integrations?google=failed&reason=${encodeURIComponent(reasonOnFail || e.message || 'exchange')}`;
    }
  }

  private async exchangeCodeForTokens(code: string) {
    const res = await axios.post(
      this.tokenUrl,
      new URLSearchParams({
        code,
        client_id: this.clientId,
        client_secret: this.clientSecret,
        redirect_uri: this.redirectUri,
        grant_type: 'authorization_code',
      }).toString(),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } },
    );
    const data = res.data;
    if (!data.access_token) {
      throw new BadRequestException(`Google token exchange failed: ${data.error || 'no token'}`);
    }
    return data;
  }

  private async fetchProfile(accessToken: string) {
    try {
      const res = await axios.get(this.userInfoUrl, { headers: { Authorization: `Bearer ${accessToken}` } });
      return res.data;
    } catch {
      return {};
    }
  }

  /**
   * Find the owner's MyBusiness account + a location for the agents. The v1
   * Account Management API replaces the retired /v4 endpoints. Errors are NOT
   * silently swallowed: we record the HTTP status so NO_BUSINESS can be told
   * apart from "the business.manage scope was never granted" (403).
   */
  private async discoverBusiness(accessToken: string) {
    const headers = { Authorization: `Bearer ${accessToken}` };
    let accountId: string | null = null;
    let locationId: string | null = null;
    let locationName: string | null = null;
    let discoveryError: string | null = null;

    try {
      const accountsRes = await axios.get(`${this.accountManagementBase}/accounts`, { headers });
      const accounts: any[] = (accountsRes.data && accountsRes.data.accounts) || [];
      if (accounts.length > 0) {
        accountId = String(accounts[0].accountId || accounts[0].name || accounts[0].resourceName || '').split('/').pop();
      }
    } catch (e: any) {
      discoveryError = `accounts: HTTP ${e.response?.status ?? 'network'} — ${e.message}`;
      this.logger.warn(`MyBusiness accounts discovery failed: ${discoveryError}`);
      return { accountId, locationId, locationName, discoveryError };
    }

    if (accountId) {
      try {
        // The live v1 ListLocations requires a readMask (Google now 400s without
        // it) and returns the id inside `name` ("locations/<id>") plus `title`.
        const locRes = await axios.get(
          `${this.accountManagementBase}/accounts/${accountId}/locations`,
          { headers, params: { readMask: 'title,name' } },
        );
        const locations: any[] = (locRes.data && locRes.data.locations) || [];
        if (locations.length > 0) {
          const first = locations[0];
          locationId = String(first.name || first.locationId || first.resourceName || '').split('/').pop();
          locationName = first.title || null;
        }
      } catch (e: any) {
        discoveryError = discoveryError || `locations: HTTP ${e.response?.status ?? 'network'} — ${e.message}`;
        this.logger.warn(`MyBusiness locations discovery failed: HTTP ${e.response?.status ?? 'network'} — ${e.message}`);
      }
    }

    return { accountId, locationId, locationName, discoveryError: null };
  }

  /** Store the live tokens where the growth agents read GBP credentials. */
  private async persistIntegration(
    tenantId: string,
    businessId: string | null,
    name: string,
    credentials: Record<string, any>,
    status: 'CONNECTED' | 'NO_BUSINESS' | 'SCOPE_MISSING',
  ) {
    // Normalize: empty string means "not bound to a specific business", so
    // re-auths with the same tenant always find and update the existing row
    // instead of creating a duplicate integration.
    const normalizedBusinessId = businessId || null;
    const existing = await this.prisma.client.integration.findFirst({
      where: { tenantId, provider: 'GOOGLE_BUSINESS_PROFILE', businessId: normalizedBusinessId },
    });

    // Only stamp connectedAt when we actually have a live profile. A token-only
    // record (no GBP found) should not read as "connected" on the UI.
    const connectedAt = status === 'CONNECTED' ? new Date() : existing?.connectedAt ?? null;
    // P0.3 — encrypt the OAuth secret fields before they hit the DB.
    const encrypted = this.cipher.encryptCredentials(credentials);

    if (existing) {
      await this.prisma.client.integration.update({
        where: { id: existing.id },
        data: {
          name,
          status,
          credentials: encrypted as any,
          connectedAt,
          lastError: null,
        },
      });
    } else {
      await this.prisma.client.integration.create({
        data: {
          tenantId,
          businessId: normalizedBusinessId,
          provider: 'GOOGLE_BUSINESS_PROFILE',
          name,
          status,
          credentials: encrypted as any,
          config: { source: 'google_oauth' } as any,
          connectedAt,
        },
      });
    }

    // P1.10 — a credential connection/rotation is a sensitive-config change;
    // audit it (redacted: no token values, only what changed + the status).
    this.audit?.record({
      tenantId,
      type: 'AUDIT:CREDENTIAL_CHANGE',
      source: 'google-oauth',
      businessId: businessId ?? null,
      payload: {
        provider: 'GOOGLE_BUSINESS_PROFILE',
        action: existing ? 'rotate' : 'connect',
        status,
        hasAccessToken: Boolean(encrypted.accessToken),
        hasRefreshToken: Boolean(encrypted.refreshToken),
        googleEmail: encrypted.googleEmail ?? null,
        encrypted: this.cipher.isEnabled(),
      },
    });
  }

  private async persistOAuthCredential(tenantId: string, businessId: string | null, tokens: any, profile: any) {
    const normalizedBusinessId = businessId || null;
    // P0.3 — the OAuthCredential table is plaintext too; encrypt both tokens.
    const record = {
      tenantId,
      businessId: normalizedBusinessId,
      provider: 'GOOGLE_BUSINESS_PROFILE',
      accessToken: this.cipher.encryptValue(String(tokens.access_token).slice(0, 2000)),
      refreshToken: tokens.refresh_token ? this.cipher.encryptValue(String(tokens.refresh_token).slice(0, 2000)) : null,
      expiresAt: tokens.expires_in ? new Date(Date.now() + tokens.expires_in * 1000) : null,
      scope: this.scope.slice(0, 500),
    };

    const existing = await this.prisma.client.oAuthCredential.findFirst({
      where: { tenantId, provider: 'GOOGLE_BUSINESS_PROFILE', businessId: normalizedBusinessId },
    });

    if (existing) {
      await this.prisma.client.oAuthCredential.update({ where: { id: existing.id }, data: record as any });
    } else {
      await this.prisma.client.oAuthCredential.create({ data: record as any });
    }

    // P1.10 — credential rotation audit (redacted).
    this.audit?.record({
      tenantId,
      type: 'AUDIT:CREDENTIAL_CHANGE',
      source: 'google-oauth',
      businessId: businessId ?? null,
      payload: {
        provider: 'GOOGLE_BUSINESS_PROFILE',
        action: existing ? 'rotate' : 'upsert',
        hasAccessToken: Boolean(record.accessToken),
        hasRefreshToken: Boolean(record.refreshToken),
        encrypted: this.cipher.isEnabled(),
      },
    });
  }
}

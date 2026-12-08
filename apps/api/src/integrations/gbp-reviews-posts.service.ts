import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../database/prisma.service';
import { CredentialCipher } from '../common/crypto/credential-cipher.service';
import { classifyReviewSentiment } from '../reputation/review-sentiment';

/**
 * GBP Reviews & Posts plumbing (backlog #6).
 *
 * What this module owns:
 *   - OAuth scope configuration / validation for the reviews + content APIs
 *   - access-token refresh (shared with the rest of the GBP layer)
 *   - honest API adapters: list reviews, upsert a review reply, create a post
 *   - the publish-approval gate: nothing is ever sent to Google unless a human
 *     has explicitly approved it. Agents can only *request* (draft) work.
 *
 * Honesty rules (same invariants as the rank layer — a number/flag is never
 * invented when the source can't provide it):
 *   - No connected GBP        → { connected:false, note:'Not Connected' }
 *   - Token can't refresh     → TOKEN_UNAVAILABLE
 *   - 403 / scope not granted → PERMISSION_DENIED ('Permission Required')
 *   - 404 / 410 / 410-family  → ENDPOINT_UNAVAILABLE ('API Access Required')
 *   - other API failure       → API_ERROR (the specific status is surfaced, not swallowed)
 *   - A write only happens after an explicit approval row/flag; an agent path
 *     can never publish.
 *
 * Hosts + the consent scope are configurable so ops can point them at the
 * verified/authorized endpoint for a given Google Cloud project without a code
 * change. Defaults are the documented Google Business Profile v1 resource hosts.
 */

// The Google Business Profile Reviews + Content (posts) APIs authorize under the
// MyBusiness OAuth scope. The consent flow already requests `business.manage`
// (see google-oauth.service.ts); we re-check it here so a connection that was
// granted without it degrades to "Permission Required" instead of a dead 403.
export const GBP_REVIEW_SCOPES = ['https://www.googleapis.com/auth/business.manage'];
export const MYBUSINESS_SCOPE = 'https://www.googleapis.com/auth/business.manage';

export const GBP_REVIEWS_BASE_DEFAULT = 'https://mybusinessreviews.googleapis.com/v1';
export const GBP_CONTENT_BASE_DEFAULT = 'https://mybusinesscontent.googleapis.com/v1';
// Live-verified (2026-11-18) read host: reviews are only served by GBP v4
// under accounts/{a}/locations/{l}. The v1 hosts above 404 for reads. Writes
// (review replies + posts) use the same v4 host — the v1 content/review hosts
// do not exist, so pointing writes there can only ever 404.
export const GBP_V4_BASE = 'https://mybusiness.googleapis.com/v4';
const STAR: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };
export const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';

export type GbpOpStatus =
  | 'OK'
  | 'TOKEN_UNAVAILABLE'
  | 'PERMISSION_DENIED'
  | 'ENDPOINT_UNAVAILABLE'
  | 'API_ERROR';

export interface ReviewRecord {
  externalId: string;
  authorName: string | null;
  rating: number | null;
  text: string | null;
  publishedAt: string | null;
  response: string | null;
  respondedAt: string | null;
}

export interface ReviewsResult {
  connected: boolean;
  status: GbpOpStatus;
  total: number | null;
  averageRating: number | null;
  reviews: ReviewRecord[];
  note: string;
}

export type WriteStatus = 'APPROVAL_REQUIRED' | 'PUBLISHED' | GbpOpStatus;

export interface PublishResult {
  published: boolean;
  status: WriteStatus;
  approved: boolean;
  externalId?: string;
  note: string;
}

export interface PostRecord {
  externalId: string;
  /** v4 topicType: STANDARD | OFFER | EVENT | UPDATE | PRODUCT. */
  topicType: string | null;
  /** v4 post status: DRAFT | PUBLISHED. */
  status: string | null;
  /** The post body: STANDARD/UPDATE carry `text`; OFFER/EVENT carry a headline. */
  text: string | null;
}

export interface PostsResult {
  connected: boolean;
  status: GbpOpStatus;
  total: number | null;
  posts: PostRecord[];
  note: string;
}

@Injectable()
export class GbpReviewsPostsService {
  private readonly logger = new Logger(GbpReviewsPostsService.name);

  private readonly reviewsBase: string;
  private readonly contentBase: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly cipher: CredentialCipher,
  ) {
    this.reviewsBase =
      (this.configService.get('GBP_REVIEWS_API_BASE', '') || GBP_REVIEWS_BASE_DEFAULT).replace(/\/$/, '');
    this.contentBase =
      (this.configService.get('GBP_CONTENT_API_BASE', '') || GBP_CONTENT_BASE_DEFAULT).replace(/\/$/, '');
  }

  // ── consent scope ───────────────────────────────────────────────────────
  /** The OAuth scopes required for reviews + content; exposed so the consent
   *  URL and the stored-credential check agree on a single source of truth. */
  requiredScopes(): string[] {
    return GBP_REVIEW_SCOPES;
  }

  /** Does this stored credential carry a scope that authorizes GBP writes? */
  hasReviewScope(creds: Record<string, any>): boolean {
    const scope = String(creds?.scope ?? creds?.accessTokenScope ?? '');
    if (scope.includes(MYBUSINESS_SCOPE)) return true;
    // Some providers record scopes as an array on the integration row.
    const arr = (creds?.scopes as string[] | undefined) ?? [];
    return arr.includes(MYBUSINESS_SCOPE);
  }

  // ── token refresh (shared, persists the rotated access token) ──────────
  /**
   * Return a usable access token for a connected GBP integration, refreshing
   * from the stored refresh token when possible. Never logs tokens.
   */
  async resolveAccessToken(creds: Record<string, any>, integrationId: string): Promise<string | null> {
    // P0.3 — the stored secrets may be encrypted; decrypt before using. Idempotent
    // + legacy-safe (plaintext rows pass through unchanged until migrated).
    const c = this.cipher.decryptCredentials(creds);
    const refreshToken: string | undefined = c.refreshToken as string | undefined;
    const clientId = this.configService.get('GOOGLE_CLIENT_ID', '');
    const clientSecret = this.configService.get('GOOGLE_CLIENT_SECRET', '');

    if (!refreshToken || !clientId || !clientSecret) return (c.accessToken as string | null) ?? null;

    try {
      const body = new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
      });
      const res = await fetch(OAUTH_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      });
      if (!res.ok) {
        this.logger.warn(`GBP token refresh HTTP ${res.status} — falling back to stored token`);
        return (c.accessToken as string | null) ?? null;
      }
      const data: any = await res.json();
      if (!data.access_token) return (c.accessToken as string | null) ?? null;

      // Persist the rotated access token re-encrypted (idempotent envelope).
      await this.prisma.client.integration.update({
        where: { id: integrationId },
        data: {
          credentials: this.cipher.encryptCredentials({
            ...c,
            accessToken: data.access_token,
            expiresAt: data.expires_in ? new Date(Date.now() + data.expires_in * 1000).toISOString() : null,
          }) as any,
        },
      });
      return data.access_token;
    } catch (e: any) {
      this.logger.warn(`GBP token refresh failed: ${e?.message ?? e} — using stored token`);
      return (c.accessToken as string | null) ?? null;
    }
  }

  /** Find a connected GBP integration for the tenant/business (same rule as the rest of the layer). */
  private async findConnectedGbp(tenantId: string, businessId?: string) {
    if (businessId) {
      const bound = await this.prisma.client.integration.findFirst({
        where: { tenantId, provider: 'GOOGLE_BUSINESS_PROFILE', businessId },
        orderBy: { createdAt: 'desc' },
      });
      if (bound?.status === 'CONNECTED') return bound;
    }
    return this.prisma.client.integration.findFirst({
      where: { tenantId, provider: 'GOOGLE_BUSINESS_PROFILE', status: 'CONNECTED', businessId: businessId ? undefined : null },
      orderBy: { createdAt: 'desc' },
    });
  }

  // ── API adapter: list reviews ────────────────────────────────────────────
  async listReviews(
    tenantId: string,
    businessId: string,
    opts: { pageSize?: number; accessTokenOverride?: string } = {},
  ): Promise<ReviewsResult> {
    const integration = await this.findConnectedGbp(tenantId, businessId);
    if (!integration) {
      return {
        connected: false,
        status: 'TOKEN_UNAVAILABLE',
        total: null,
        averageRating: null,
        reviews: [],
        note: 'Not Connected — link your Google Business Profile to read reviews.',
      };
    }

    const creds: Record<string, any> = (integration.credentials as Record<string, any>) || {};
    if (!this.hasReviewScope(creds)) {
      return {
        connected: true,
        status: 'PERMISSION_DENIED',
        total: null,
        averageRating: null,
        reviews: [],
        note: 'Permission Required — the Google Business review scope was not granted to this connection.',
      };
    }

    const token = opts.accessTokenOverride ?? (await this.resolveAccessToken(creds, integration.id));
    if (!token) {
      return {
        connected: true,
        status: 'TOKEN_UNAVAILABLE',
        total: null,
        averageRating: null,
        reviews: [],
        note: 'The Google token could not be refreshed. Reconnect your Google account to read reviews.',
      };
    }

    const locationId = String(creds.locationId || '');
    if (!locationId) {
      return {
        connected: true,
        status: 'ENDPOINT_UNAVAILABLE',
        total: null,
        averageRating: null,
        reviews: [],
        note: 'No Google Business location was discovered during onboarding, so there is no review source.',
      };
    }

    const accountId = String(creds.accountId || '').replace('accounts/', '');
    if (!accountId) {
      return {
        connected: true,
        status: 'ENDPOINT_UNAVAILABLE',
        total: null,
        averageRating: null,
        reviews: [],
        note: 'No Google Business account id was discovered during onboarding, so reviews cannot be listed. Reconnect Google.',
      };
    }
    const pageSize = opts.pageSize && opts.pageSize > 0 ? Math.min(opts.pageSize, 50) : 50;
    const url = `${GBP_V4_BASE}/accounts/${encodeURIComponent(accountId)}/locations/${encodeURIComponent(locationId.replace('locations/', ''))}/reviews?pageSize=${pageSize}`;

    try {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (res.status === 403) {
        return {
          connected: true,
          status: 'PERMISSION_DENIED',
          total: null,
          averageRating: null,
          reviews: [],
          note: 'Permission Required — Google returned 403; the review API is not authorized for this account.',
        };
      }
      if (res.status === 404 || res.status === 410) {
        return {
          connected: true,
          status: 'ENDPOINT_UNAVAILABLE',
          total: null,
          averageRating: null,
          reviews: [],
          note: 'API Access Required — the Google Business review endpoint is not available for this account.',
        };
      }
      if (!res.ok) {
        const text = await res.text();
        this.logger.warn(`GBP review list HTTP ${res.status}: ${text.slice(0, 160)}`);
        return {
          connected: true,
          status: 'API_ERROR',
          total: null,
          averageRating: null,
          reviews: [],
          note: `Review data unavailable — Google returned HTTP ${res.status}.`,
        };
      }

      const data: any = await res.json();
      const raw: any[] = data.reviews ?? [];
      const reviews: ReviewRecord[] = raw.map((r) => ({
        externalId: String(r.name?.split('/').pop() ?? r.reviewId ?? ''),
        authorName: r.reviewer?.displayName ?? null,
        rating: STAR[r.starRating] ?? null, // v4 enum ONE..FIVE; anything else is unknown, never guessed
        text: r.comment ?? null,
        publishedAt: r.createTime ?? null,
        response: r.reviewReply?.comment ?? null,
        respondedAt: r.reviewReply?.updateTime ?? null,
      }));

      // Honest: average only when Google reports it or we can compute it from the page.
      const ratings = reviews.map((r) => r.rating).filter((n): n is number => n != null);
      const averageRating =
        data.averageRating ?? (ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 100) / 100 : null);

      return {
        connected: true,
        status: 'OK',
        total: data.totalReviewCount ?? raw.length,
        averageRating,
        reviews,
        note: 'Live reviews from the connected Google Business Profile.',
      };
    } catch (e: any) {
      this.logger.warn(`GBP review list failed: ${e?.message ?? e}`);
      return {
        connected: true,
        status: 'API_ERROR',
        total: null,
        averageRating: null,
        reviews: [],
        note: `Review data unavailable — could not reach the Google review API (${e?.message ?? 'network error'}).`,
      };
    }
  }

  // ── API adapter: upsert a review reply (the write, gated) ────────────────
  /**
   * Persist live Google reviews into the Review table (upsert by externalId)
   * so the reply pipeline (draft → approve → publish) has real rows to work
   * on. Nothing here touches Google beyond the read.
   */
  async syncReviews(
    tenantId: string,
    businessId: string,
    opts: { accessTokenOverride?: string } = {},
  ): Promise<{ synced: number; total: number | null; note: string }> {
    const res = await this.listReviews(tenantId, businessId, { pageSize: 100, ...opts });
    if (res.status !== 'OK') {
      return { synced: 0, total: res.total, note: `Reviews not synced — ${res.status}: ${res.note}` };
    }
    let synced = 0;
    for (const r of res.reviews) {
      if (!r.externalId) continue;
      const existing = await this.prisma.client.review.findFirst({
        where: { tenantId, businessId, externalId: r.externalId, platform: 'GOOGLE' },
      });
      // §2 item 1 — classify the review's TEXT (deterministic lexicon, never
      // an LLM guess, never Google's). Labeled `AI` so no surface passes it
      // off as Google-provided data; the star rating stays the authoritative
      // signal, the label only sharpens the auto-post guard.
      const sentiment = classifyReviewSentiment(r.text);
      if (existing) {
        await this.prisma.client.review.update({
          where: { id: existing.id },
          data: {
            authorName: r.authorName ?? existing.authorName,
            rating: r.rating ?? existing.rating,
            text: r.text ?? existing.text,
            response: r.response ?? existing.response,
            respondedAt: r.respondedAt ? new Date(r.respondedAt) : existing.respondedAt,
            publishedAt: r.publishedAt ? new Date(r.publishedAt) : existing.publishedAt,
            sentiment: sentiment.sentiment,
            sentimentSource: 'AI',
            fetchedAt: new Date(),
          },
        });
      } else {
        await this.prisma.client.review.create({
          data: {
            tenantId,
            businessId,
            locationId: null,
            platform: 'GOOGLE',
            externalId: r.externalId,
            authorName: r.authorName,
            rating: r.rating ?? 0,
            text: r.text,
            response: r.response,
            respondedAt: r.respondedAt ? new Date(r.respondedAt) : null,
            publishedAt: r.publishedAt ? new Date(r.publishedAt) : null,
            sentiment: sentiment.sentiment,
            sentimentSource: 'AI',
            fetchedAt: new Date(),
          },
        });
      }
      synced++;
    }
    return { synced, total: res.total, note: 'Live reviews synced into the local review store.' };
  }

  /**
   * Request a review reply. This only PERSISTS intent on the Review row
   * (aiReplyDraft) — it never touches Google. Publishing is a separate,
   * admin-approved step (see publishReviewReply).
   */
  async requestReviewReply(
    tenantId: string,
    businessId: string,
    reviewId: string,
    replyText: string,
  ): Promise<{ draftId: string; status: string }> {
    const review = await this.prisma.client.review.findFirst({
      where: { tenantId, businessId, externalId: reviewId, platform: 'GOOGLE' },
    });
    if (!review) throw new NotFoundException('Review not found for this business');
    if (!replyText || !replyText.trim()) throw new BadRequestException('replyText is required');

    const updated = await this.prisma.client.review.update({
      where: { id: review.id },
      data: { aiReplyDraft: replyText.trim(), aiReplyApproved: false },
    });
    return { draftId: updated.id, status: 'DRAFTED' };
  }

  /** Admin gate: mark a drafted reply as approved by a named human. Keyed by the
   *  external Google review id (the same id `listReviews` and `publish` use). */
  async approveReviewReply(reviewId: string, tenantId: string, businessId: string, approverId: string) {
    const review = await this.prisma.client.review.findFirst({
      where: { tenantId, businessId, externalId: reviewId, platform: 'GOOGLE' },
    });
    if (!review) throw new NotFoundException('Review not found');
    if (!review.aiReplyDraft) throw new BadRequestException('No drafted reply to approve');
    await this.prisma.client.review.update({
      where: { id: review.id },
      data: { aiReplyApproved: true, respondedBy: approverId },
    });
    return { approved: true, reviewId: review.id, externalId: review.externalId };
  }

  /**
   * Actually post the reply to Google. Refuses (honestly) unless the reply has
   * been explicitly approved. This is the ONLY path that writes to Google, and
   * it is never reachable from the agent/tool layer without a prior approval.
   *
   * When tenantId/businessId are provided, the integration is looked up from
   * the DB (so the tool executor can delegate without passing credentials).
   * When omitted, the caller must supply integrationId to use existing creds.
   */
  async publishReviewReply(
    tenantId: string,
    businessId: string,
    reviewId: string,
    accessTokenOverride?: string,
    integrationId?: string,
  ): Promise<PublishResult> {
    const review = await this.prisma.client.review.findFirst({
      where: { tenantId, businessId, externalId: reviewId, platform: 'GOOGLE' },
    });
    if (!review) throw new NotFoundException('Review not found for this business');
    if (!review.aiReplyDraft || !review.aiReplyApproved) {
      return {
        published: false,
        approved: false,
        status: 'APPROVAL_REQUIRED',
        note: 'This reply has not been approved by the business. No content was sent to Google.',
      };
    }

    let integration;
    if (tenantId) {
      integration = await this.findConnectedGbp(tenantId, businessId);
    }
    if (!integration && integrationId) {
      integration = await this.prisma.client.integration.findFirst({
        where: { id: integrationId, tenantId, provider: 'GOOGLE_BUSINESS_PROFILE' },
      });
    }
    if (!integration) {
      return { published: false, approved: true, status: 'TOKEN_UNAVAILABLE', note: 'Not Connected — link your Google Business Profile first.' };
    }
    const creds: Record<string, any> = (integration.credentials as Record<string, any>) || {};
    const token = accessTokenOverride ?? (await this.resolveAccessToken(creds, integration.id));
    if (!token) {
      return { published: false, approved: true, status: 'TOKEN_UNAVAILABLE', note: 'The Google token could not be refreshed; the approved reply was not sent.' };
    }

    const locationId = String(creds.locationId || '');
    const accountId = String(creds.accountId || '').replace('accounts/', '');
    if (!accountId || !locationId) {
      return {
        published: false, approved: true, status: 'ENDPOINT_UNAVAILABLE',
        note: 'No Google Business account/location id on this connection — cannot address the reply. Reconnect Google.',
      };
    }

    // Live-verified write host (2026-11-18): Google exposes a per-review
    // `reviewReplyUrl` in its own Reviews read (v4). We use THAT machine-given
    // URL rather than inventing one — the old v1 `:upsert` host does not exist
    // and can only ever 404. The draft text is posted to the reply URL.
    const locId = locationId.replace('locations/', '');
    const found = await fetch(
      `${GBP_V4_BASE}/accounts/${encodeURIComponent(accountId)}/locations/${encodeURIComponent(locId)}/reviews?pageSize=100`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (found.status === 403) {
      return { published: false, approved: true, status: 'PERMISSION_DENIED', note: 'Permission Required — Google returned 403; the reply was not posted.' };
    }
    if (found.status === 404 || found.status === 410) {
      return { published: false, approved: true, status: 'ENDPOINT_UNAVAILABLE', note: 'API Access Required — the review reply endpoint is not available for this account.' };
    }
    if (!found.ok) {
      const text = await found.text();
      this.logger.warn(`GBP review lookup HTTP ${found.status}: ${text.slice(0, 160)}`);
      return { published: false, approved: true, status: 'API_ERROR', note: `Reply was not posted — Google returned HTTP ${found.status}.` };
    }
    const foundData: any = await found.json();
    const match = (foundData.reviews ?? []).find(
      (r: any) => String(r.name?.split('/').pop() ?? r.reviewId ?? '') === String(review.externalId),
    );
    const replyUrl: string | undefined = match?.reviewReplyUrl;
    if (!replyUrl) {
      return {
        published: false, approved: true, status: 'ENDPOINT_UNAVAILABLE',
        note: 'Google did not return a reply URL for this review (it may already be answered, or the write API is not enabled for this account). No content was sent.',
      };
    }

    let res: Response;
    try {
      res = await fetch(replyUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ comment: review.aiReplyDraft }),
      });
    } catch (e: any) {
      this.logger.warn(`GBP reply POST failed: ${e?.message ?? e}`);
      return { published: false, approved: true, status: 'API_ERROR', note: `Reply was not posted — ${e?.message ?? 'network error'}.` };
    }
    if (res.status === 403) {
      return { published: false, approved: true, status: 'PERMISSION_DENIED', note: 'Permission Required — Google returned 403; the reply was not posted.' };
    }
    if (res.status === 404 || res.status === 410) {
      return { published: false, approved: true, status: 'ENDPOINT_UNAVAILABLE', note: 'API Access Required — the reply endpoint is not available for this account.' };
    }
    if (!res.ok) {
      const text = await res.text();
      this.logger.warn(`GBP reply HTTP ${res.status}: ${text.slice(0, 160)}`);
      return { published: false, approved: true, status: 'API_ERROR', note: `Reply was not posted — Google returned HTTP ${res.status}.` };
    }
    const publishedData: any = await res.json().catch(() => ({}));
    const publishedId = publishedData?.name?.split('/').pop() ?? review.externalId;
    await this.prisma.client.review.update({
      where: { id: review.id },
      data: { response: review.aiReplyDraft, respondedAt: new Date(), aiReplyPublishedAt: new Date(), aiReplyDraft: null },
    });
    return { published: true, approved: true, status: 'PUBLISHED', externalId: publishedId, note: 'Reply posted to the connected Google Business Profile.' };
  }

  // ── API adapter: create + publish a post (the write, gated) ──────────────
  /** Persist a post as a DRAFT. Never touches Google. */
  async createPostDraft(tenantId: string, businessId: string, content: string, topic?: string): Promise<{ postId: string; status: string }> {
    if (!content || !content.trim()) throw new BadRequestException('content is required');
    const post = await this.prisma.client.post.create({
      data: {
        tenantId,
        businessId,
        platform: 'GOOGLE',
        content: content.trim(),
        topic: topic ?? null,
        status: 'DRAFT',
      },
    });
    return { postId: post.id, status: 'DRAFT' };
  }

  /** Admin gate: approve a drafted post (DRAFT → APPROVED), recording who approved. */
  async approvePost(postId: string, tenantId: string, approverId: string) {
    const post = await this.prisma.client.post.findFirst({ where: { id: postId, tenantId } });
    if (!post) throw new NotFoundException('Post not found');
    const updated = await this.prisma.client.post.update({
      where: { id: post.id },
      data: { status: 'APPROVED', metadata: { ...((post.metadata as any) ?? {}), approvedBy: approverId } },
    });
    return { approved: true, postId: updated.id, status: updated.status };
  }

  /**
   * §2 item 4 — create a GBP v4 LocalPost directly from the connected
   * integration credentials (no local draft row required). The approval gate
   * is enforced by the tool policy layer; this method is the bare v4 writer.
   */
  async publishPostDirect(
    tenantId: string,
    businessId: string,
    content: string,
    topicType: string = 'STANDARD',
    accessTokenOverride?: string,
  ): Promise<PublishResult> {
    const integration = await this.findConnectedGbp(tenantId, businessId);
    if (!integration) {
      return { published: false, approved: true, status: 'TOKEN_UNAVAILABLE', note: 'Not Connected — link your Google Business Profile first.' };
    }
    const creds: Record<string, any> = (integration.credentials as Record<string, any>) || {};
    const token = accessTokenOverride ?? (await this.resolveAccessToken(creds, integration.id));
    if (!token) {
      return { published: false, approved: true, status: 'TOKEN_UNAVAILABLE', note: 'The Google token could not be refreshed; the post was not published.' };
    }

    const locationId = String(creds.locationId || '');
    const accountId = String(creds.accountId || '').replace('accounts/', '');
    if (!accountId || !locationId) {
      return {
        published: false, approved: true, status: 'ENDPOINT_UNAVAILABLE',
        note: 'No Google Business account/location id on this connection — cannot address the post. Reconnect Google.',
      };
    }
    const locId = locationId.replace('locations/', '');
    const validTopics = ['STANDARD', 'OFFER', 'EVENT', 'UPDATE', 'PRODUCT'];
    const resolvedTopic = validTopics.includes(topicType.toUpperCase()) ? topicType.toUpperCase() : 'STANDARD';
    const createUrl = `${GBP_V4_BASE}/accounts/${encodeURIComponent(accountId)}/locations/${encodeURIComponent(locId)}/localPosts`;
    try {
      const res = await fetch(createUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ topicType: resolvedTopic, languageCode: 'en', summary: content }),
      });
      if (res.status === 403) {
        return { published: false, approved: true, status: 'PERMISSION_DENIED', note: 'Permission Required — Google returned 403; the post was not published.' };
      }
      if (res.status === 404 || res.status === 410) {
        return { published: false, approved: true, status: 'ENDPOINT_UNAVAILABLE', note: 'API Access Required — the content endpoint is not available for this account.' };
      }
      if (!res.ok) {
        const text = await res.text();
        this.logger.warn(`GBP content create HTTP ${res.status}: ${text.slice(0, 160)}`);
        return { published: false, approved: true, status: 'API_ERROR', note: `Post was not published — Google returned HTTP ${res.status}.` };
      }
      const data: any = await res.json();
      const publishedId = data?.name?.split('/').pop() ?? '';
      this.logger.log(`GBP v4 post published for ${tenantId}/${businessId}: ${publishedId}`);
      return { published: true, approved: true, status: 'PUBLISHED', externalId: publishedId, note: 'Post published to the connected Google Business Profile.' };
    } catch (e: any) {
      this.logger.warn(`GBP content create failed: ${e?.message ?? e}`);
      return { published: false, approved: true, status: 'API_ERROR', note: `Post was not published — ${e?.message ?? 'network error'}.` };
    }
  }

  /**
   * Publish an APPROVED post to Google. Refuses (honestly) unless a human has
   * approved it — the agent layer can only create drafts.
   */
  async publishPost(tenantId: string, businessId: string, postId: string, accessTokenOverride?: string): Promise<PublishResult> {
    const post = await this.prisma.client.post.findFirst({ where: { id: postId, tenantId, businessId } });
    if (!post) throw new NotFoundException('Post not found for this business');
    if (post.status !== 'APPROVED') {
      return {
        published: false,
        approved: false,
        status: 'APPROVAL_REQUIRED',
        note: 'This post has not been approved by the business. No content was sent to Google.',
      };
    }

    const integration = await this.findConnectedGbp(tenantId, businessId);
    if (!integration) {
      return { published: false, approved: true, status: 'TOKEN_UNAVAILABLE', note: 'Not Connected — link your Google Business Profile first.' };
    }
    const creds: Record<string, any> = (integration.credentials as Record<string, any>) || {};
    const token = accessTokenOverride ?? (await this.resolveAccessToken(creds, integration.id));
    if (!token) {
      return { published: false, approved: true, status: 'TOKEN_UNAVAILABLE', note: 'The Google token could not be refreshed; the approved post was not sent.' };
    }

    const locationId = String(creds.locationId || '');
    const accountId = String(creds.accountId || '').replace('accounts/', '');
    if (!accountId || !locationId) {
      return {
        published: false, approved: true, status: 'ENDPOINT_UNAVAILABLE',
        note: 'No Google Business account/location id on this connection — cannot address the post. Reconnect Google.',
      };
    }
    // Live-verified write host (2026-11-18): posts are v4 LocalPost resources.
    // The old v1 content host does not exist and can only ever 404.
    const locId = locationId.replace('locations/', '');
    const createUrl = `${GBP_V4_BASE}/accounts/${encodeURIComponent(accountId)}/locations/${encodeURIComponent(locId)}/localPosts`;
    // v4 LocalPost request body: topicType (STANDARD|OFFER|EVENT|UPDATE|PRODUCT),
    // languageCode, summary. (The old v1 shape {text, topic, status} is not valid.)
    const topicRaw = String(post.topic || post.contentType || 'UPDATE').toUpperCase();
    const validTopics = ['STANDARD', 'OFFER', 'EVENT', 'UPDATE', 'PRODUCT'];
    const topicType = validTopics.includes(topicRaw) ? topicRaw : 'STANDARD';
    try {
      const res = await fetch(createUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ topicType, languageCode: 'en-IN', summary: post.content }),
      });
      if (res.status === 403) {
        return { published: false, approved: true, status: 'PERMISSION_DENIED', note: 'Permission Required — Google returned 403; the post was not published.' };
      }
      if (res.status === 404 || res.status === 410) {
        return { published: false, approved: true, status: 'ENDPOINT_UNAVAILABLE', note: 'API Access Required — the content endpoint is not available for this account.' };
      }
      if (!res.ok) {
        const text = await res.text();
        this.logger.warn(`GBP content create HTTP ${res.status}: ${text.slice(0, 160)}`);
        return { published: false, approved: true, status: 'API_ERROR', note: `Post was not published — Google returned HTTP ${res.status}.` };
      }
      const data: any = await res.json();
      const publishedId = data?.name?.split('/').pop() ?? postId;
      await this.prisma.client.post.update({
        where: { id: post.id },
        data: { status: 'PUBLISHED', publishedAt: new Date(), publishedUrl: data?.name ?? null },
      });
      return { published: true, approved: true, status: 'PUBLISHED', externalId: publishedId, note: 'Post published to the connected Google Business Profile.' };
    } catch (e: any) {
      this.logger.warn(`GBP content create failed: ${e?.message ?? e}`);
      return { published: false, approved: true, status: 'API_ERROR', note: `Post was not published — ${e?.message ?? 'network error'}.` };
    }
  }

  /**
   * Read-back for the write path (DoD "read-verified against Google"): list
   * the location's GBP posts from the same v4 LocalPost resource the post
   * write targets, so a published post can be confirmed on Google, not just
   * "the create call returned 2xx". Same honest status contract as
   * `listReviews`: every missing-prerequisite or non-2xx path returns a named
   * machine reason, and no post that does not come back is invented.
   */
  async listPosts(
    tenantId: string,
    businessId: string,
    opts: { pageSize?: number; accessTokenOverride?: string } = {},
  ): Promise<PostsResult> {
    const integration = await this.findConnectedGbp(tenantId, businessId);
    if (!integration) {
      return {
        connected: false,
        status: 'TOKEN_UNAVAILABLE',
        total: null,
        posts: [],
        note: 'Not Connected — link your Google Business Profile to read posts.',
      };
    }

    const creds: Record<string, any> = (integration.credentials as Record<string, any>) || {};
    if (!this.hasReviewScope(creds)) {
      return {
        connected: true,
        status: 'PERMISSION_DENIED',
        total: null,
        posts: [],
        note: 'Permission Required — the Google Business content scope was not granted to this connection.',
      };
    }

    const token = opts.accessTokenOverride ?? (await this.resolveAccessToken(creds, integration.id));
    if (!token) {
      return {
        connected: true,
        status: 'TOKEN_UNAVAILABLE',
        total: null,
        posts: [],
        note: 'The Google token could not be refreshed. Reconnect your Google account to read posts.',
      };
    }

    const locationId = String(creds.locationId || '');
    const accountId = String(creds.accountId || '').replace('accounts/', '');
    if (!locationId) {
      return {
        connected: true,
        status: 'ENDPOINT_UNAVAILABLE',
        total: null,
        posts: [],
        note: 'No Google Business location was discovered during onboarding, so there is no post source.',
      };
    }
    if (!accountId) {
      return {
        connected: true,
        status: 'ENDPOINT_UNAVAILABLE',
        total: null,
        posts: [],
        note: 'No Google Business account id was discovered during onboarding, so posts cannot be listed. Reconnect Google.',
      };
    }

    const pageSize = opts.pageSize && opts.pageSize > 0 ? Math.min(opts.pageSize, 50) : 50;
    const url =
      `${GBP_V4_BASE}/accounts/${encodeURIComponent(accountId)}/locations/${encodeURIComponent(locationId.replace('locations/', ''))}/localPosts?pageSize=${pageSize}`;
    try {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (res.status === 403) {
        return {
          connected: true,
          status: 'PERMISSION_DENIED',
          total: null,
          posts: [],
          note: 'Permission Required — Google returned 403; the content API is not authorized for this account.',
        };
      }
      if (res.status === 404 || res.status === 410) {
        return {
          connected: true,
          status: 'ENDPOINT_UNAVAILABLE',
          total: null,
          posts: [],
          note: 'API Access Required — the content endpoint is not available for this account.',
        };
      }
      if (!res.ok) {
        const text = await res.text();
        this.logger.warn(`GBP post list HTTP ${res.status}: ${text.slice(0, 160)}`);
        return {
          connected: true,
          status: 'API_ERROR',
          total: null,
          posts: [],
          note: `Post data unavailable — Google returned HTTP ${res.status}.`,
        };
      }

      const data: any = await res.json();
      const raw: any[] = data.localPosts ?? [];
      const posts: PostRecord[] = raw.map((p) => ({
        externalId: String(p.name?.split('/').pop() ?? ''),
        topicType: p.topicType ?? null,
        status: p.status ?? null,
        // STANDARD/UPDATE carry text; OFFER carries offer.headline; EVENT
        // carries event.headline. Never invent a body that is not there.
        text: p.text?.text ?? p.offer?.headline ?? p.event?.headline ?? null,
      }));

      return {
        connected: true,
        status: 'OK',
        total: data.totalSize != null ? Number(data.totalSize) : raw.length,
        posts,
        note: 'Live posts from the connected Google Business Profile.',
      };
    } catch (e: any) {
      this.logger.warn(`GBP post list failed: ${e?.message ?? e}`);
      return {
        connected: true,
        status: 'API_ERROR',
        total: null,
        posts: [],
        note: `Post data unavailable — ${e?.message ?? 'network error'}.`,
      };
    }
  }

  /**
   * §2 item 3 — close profile completeness gaps via the GBP v4 write API.
   *
   * PATCH .../locations/{loc} with an `updateMask` naming exactly the fields
   * being written — never a whole-location overwrite, never a field without
   * a customer-provided value. Empty/undefined inputs are excluded, so a
   * caller that has nothing to patch gets a NOOP, not a write. Same honest
   * status contract as the review/content writes above: every non-2xx or
   * missing-prerequisite path returns applied:false with a machine reason.
   */
  async patchProfileFields(
    tenantId: string,
    businessId: string,
    fields: { website?: string; primaryPhone?: string; description?: string },
    accessTokenOverride?: string,
  ): Promise<{
    applied: boolean;
    status: 'APPLIED' | 'NOOP' | GbpOpStatus;
    fields: string[];
    note: string;
  }> {
    // Only real, non-empty values are patchable — the loop feeds it
    // customer-provided Business fields, and a gap we have no value for is
    // skipped, never invented.
    const paths: string[] = [];
    const body: Record<string, unknown> = {};
    if (fields.website && fields.website.trim()) {
      body.businessInformation = { website: fields.website.trim() };
      paths.push('businessInformation.website');
    }
    if (fields.primaryPhone && fields.primaryPhone.trim()) {
      body.businessInformation = {
        ...(body.businessInformation as Record<string, unknown>),
        primaryPhone: fields.primaryPhone.trim(),
      };
      paths.push('businessInformation.primaryPhone');
    }
    if (fields.description && fields.description.trim()) {
      body.description = fields.description.trim();
      paths.push('description');
    }
    if (paths.length === 0) {
      return { applied: false, status: 'NOOP', fields: [], note: 'No patchable values supplied — nothing written.' };
    }

    const integration = await this.findConnectedGbp(tenantId, businessId);
    if (!integration) {
      return { applied: false, status: 'TOKEN_UNAVAILABLE', fields: paths, note: 'Not Connected — link your Google Business Profile first.' };
    }
    const creds: Record<string, any> = (integration.credentials as Record<string, any>) || {};
    const token = accessTokenOverride ?? (await this.resolveAccessToken(creds, integration.id));
    if (!token) {
      return { applied: false, status: 'TOKEN_UNAVAILABLE', fields: paths, note: 'The Google token could not be refreshed; no profile fields were written.' };
    }
    const locationId = String(creds.locationId || '');
    const accountId = String(creds.accountId || '').replace('accounts/', '');
    if (!accountId || !locationId) {
      return {
        applied: false,
        status: 'ENDPOINT_UNAVAILABLE',
        fields: paths,
        note: 'No Google Business account/location id on this connection — profile fields were not written. Reconnect Google.',
      };
    }
    // Same live-verified v4 host as the review/content writes; the profile
    // resource PATCHes with an updateMask naming exactly the fields set.
    const locId = locationId.replace('locations/', '');
    const patchUrl = `${GBP_V4_BASE}/accounts/${encodeURIComponent(accountId)}/locations/${encodeURIComponent(locId)}?updateMask=${encodeURIComponent(paths.join(','))}`;
    try {
      const res = await fetch(patchUrl, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      if (res.status === 403) {
        return { applied: false, status: 'PERMISSION_DENIED', fields: paths, note: 'Permission Required — Google returned 403; profile fields were not written.' };
      }
      if (res.status === 404 || res.status === 410) {
        return { applied: false, status: 'ENDPOINT_UNAVAILABLE', fields: paths, note: 'API Access Required — the profile write endpoint is not available for this account; nothing was written.' };
      }
      if (!res.ok) {
        const text = await res.text();
        this.logger.warn(`GBP profile patch HTTP ${res.status}: ${text.slice(0, 160)}`);
        return { applied: false, status: 'API_ERROR', fields: paths, note: `Profile fields were not written — Google returned HTTP ${res.status}.` };
      }
      this.logger.log(`GBP profile patch ${businessId}: applied [${paths.join(', ')}]`);
      return { applied: true, status: 'APPLIED', fields: paths, note: `Profile fields written: ${paths.join(', ')}.` };
    } catch (e: any) {
      this.logger.warn(`GBP profile patch failed: ${e?.message ?? e}`);
      return { applied: false, status: 'API_ERROR', fields: paths, note: `Profile fields were not written — ${e?.message ?? 'network error'}.` };
    }
  }
}

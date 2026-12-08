import {
  GbpReviewsPostsService,
  MYBUSINESS_SCOPE,
  OAUTH_TOKEN_URL,
} from '../src/integrations/gbp-reviews-posts.service';
import { CredentialCipher } from '../src/common/crypto/credential-cipher.service';

// Hand-instantiated service with a mock Prisma and a per-test global.fetch mock.
// No @nestjs/testing needed (matches the other API specs).

function makeService(overrides: any = {}) {
  const calls = {
    integrationUpdate: jest.fn(),
    reviewUpdate: jest.fn(),
    postUpdate: jest.fn(),
  };
  const integration = {
    findFirst: jest.fn().mockResolvedValue(overrides.gbp ?? null),
    update: calls.integrationUpdate,
  };
  const review = {
    findFirst: jest.fn().mockResolvedValue(overrides.review ?? null),
    update: calls.reviewUpdate,
  };
  const post = {
    findFirst: jest.fn().mockResolvedValue(overrides.post ?? null),
    update: calls.postUpdate,
    create: jest.fn(),
  };
  const prisma: any = { client: { integration, review, post } };
  // Mirror Nest's ConfigService env resolution for the keys the service reads;
  // GBP host overrides stay undefined so documented defaults are exercised.
  const config: any = {
    get: (key: string) => (key === 'GOOGLE_CLIENT_ID' || key === 'GOOGLE_CLIENT_SECRET' ? process.env[key] : undefined),
  };
  const cipher = new CredentialCipher();
  return { svc: new GbpReviewsPostsService(prisma, config, cipher), cipher, calls, integration, review, post };
}

const CRED_OK: any = { accessToken: 'tok', scope: MYBUSINESS_SCOPE, accountId: 'acc1', locationId: 'loc1', locationName: 'Main' };
const T = 't1';
const B = 'b1';

// A connected GBP row carrying the review+content scope, so listPosts can
// get past the scope + token checks to the v4 GET localPosts call.
const GBP_CONNECTED: any = { id: 'int1', status: 'CONNECTED', credentials: CRED_OK };

function jsonResponse(status: number, body: any, ok = status < 400) {
  return { ok, status, json: async () => body, text: async () => JSON.stringify(body) };
}

let originalFetch: any;
beforeAll(() => { originalFetch = global.fetch; });
afterEach(() => {
  global.fetch = originalFetch;
  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_SECRET;
  jest.clearAllMocks();
});

describe('GbpReviewsPostsService honesty (mocked, no live Google)', () => {
  it('no connected GBP -> connected:false, note "Not Connected", zero Google calls', async () => {
    const { svc } = makeService();
    const fetchMock = jest.fn();
    global.fetch = fetchMock;
    const res = await svc.listReviews(T, B);
    expect(res.connected).toBe(false);
    expect(res.status).toBe('TOKEN_UNAVAILABLE');
    expect(res.note).toContain('Not Connected');
    expect(res.averageRating).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('connected but no token/refresh -> TOKEN_UNAVAILABLE, "API Access Required"', async () => {
    // scope present but no accessToken/refreshToken: cannot build a header.
    const { svc } = makeService({ gbp: { id: 'g', credentials: { scope: MYBUSINESS_SCOPE, locationId: 'loc1' } } });
    const fetchMock = jest.fn();
    global.fetch = fetchMock;
    const res = await svc.listReviews(T, B);
    expect(res.connected).toBe(true);
    expect(res.status).toBe('TOKEN_UNAVAILABLE');
    expect(res.averageRating).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('200 success -> maps reviews, computes averageRating, one call', async () => {
    const { svc } = makeService({ gbp: { id: 'g', credentials: CRED_OK } });
    const fetchMock = jest.fn().mockResolvedValue(
      jsonResponse(200, { reviews: [
        { name: 'accounts/acc1/locations/loc1/reviews/r1', starRating: 'FIVE', comment: 'Great', reviewId: 'r1', createTime: '2024-01-01', reviewer: { displayName: 'Ann' } },
        { name: 'accounts/acc1/locations/loc1/reviews/r2', starRating: 'FOUR', comment: 'Good', reviewId: 'r2', reviewReply: { comment: 'Thanks' } },
      ] }),
    );
    global.fetch = fetchMock;
    const res = await svc.listReviews(T, B);
    expect(res.status).toBe('OK');
    expect(res.reviews).toHaveLength(2);
    expect(res.reviews[0].externalId).toBe('r1');
    expect(res.reviews[0].rating).toBe(5);
    expect(res.averageRating).toBe(4.5);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    // Live-verified v4 shape (2026-11-18): enum stars, reviewer.displayName, reviewReply.comment.
    expect(String(fetchMock.mock.calls[0][0])).toContain('mybusiness.googleapis.com/v4/accounts/acc1/locations/loc1/reviews');
    expect(res.reviews[0].authorName).toBe('Ann');
    expect(res.reviews[1].response).toBe('Thanks');
  });

  it('200 with no ratings -> averageRating null (never fabricated)', async () => {
    const { svc } = makeService({ gbp: { id: 'g', credentials: CRED_OK } });
    global.fetch = jest.fn().mockResolvedValue(
      jsonResponse(200, { reviews: [{ name: 'locations/loc1/reviews/r3', comment: 'no stars' }] }),
    );
    const res = await svc.listReviews(T, B);
    expect(res.status).toBe('OK');
    expect(res.reviews[0].rating).toBeNull();
    expect(res.averageRating).toBeNull();
  });

  it('403 -> PERMISSION_DENIED, "Permission Required"', async () => {
    const { svc } = makeService({ gbp: { id: 'g', credentials: CRED_OK } });
    global.fetch = jest.fn().mockResolvedValue(
      jsonResponse(403, { error: { code: 403, message: 'not authorized' } }, false),
    );
    const res = await svc.listReviews(T, B);
    expect(res.status).toBe('PERMISSION_DENIED');
    expect(res.note).toContain('Permission Required');
  });

  it('404 -> ENDPOINT_UNAVAILABLE, "API Access Required"', async () => {
    const { svc } = makeService({ gbp: { id: 'g', credentials: CRED_OK } });
    global.fetch = jest.fn().mockResolvedValue(
      jsonResponse(404, { error: { code: 404 } }, false),
    );
    const res = await svc.listReviews(T, B);
    expect(res.status).toBe('ENDPOINT_UNAVAILABLE');
    expect(res.note).toContain('API Access Required');
  });

  it('expired token + client creds -> refreshes, persists new token, then lists (2 fetches)', async () => {
    const { svc, calls, integration, cipher } = makeService({
      gbp: {
        id: 'g',
        credentials: { ...CRED_OK, accessToken: 'old', refreshToken: 'rt', expiresAt: new Date(Date.now() - 1000).toISOString() },
      },
    });
    process.env.GOOGLE_CLIENT_ID = 'cid';
    process.env.GOOGLE_CLIENT_SECRET = 'cs';
    const fetchMock = jest.fn()
      .mockResolvedValueOnce(jsonResponse(200, { access_token: 'new', expires_in: 3600 })) // token refresh
      .mockResolvedValueOnce(jsonResponse(200, { reviews: [] }));                                // list
    global.fetch = fetchMock;
    const res = await svc.listReviews(T, B);
    expect(res.status).toBe('OK');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toBe(OAUTH_TOKEN_URL);
    expect(calls.integrationUpdate).toHaveBeenCalledTimes(1);
    expect(calls.integrationUpdate.mock.calls[0][0].where).toEqual({ id: 'g' });
    // P0.3: the rotated access token is persisted encrypted at rest. In
    // passthrough dev mode (no key) it is plaintext 'new'; with a key set it is
    // an ENC:v1 envelope. Either way it must DECRYPT back to 'new'.
    const persisted = calls.integrationUpdate.mock.calls[0][0].data.credentials.accessToken;
    expect(cipher.decryptValue(persisted)).toBe('new');
  });

  it('expired token + refresh fails -> falls back to stored token, still reports real status', async () => {
    const { svc } = makeService({
      gbp: {
        id: 'g',
        credentials: { ...CRED_OK, accessToken: 'stale', refreshToken: 'bad', expiresAt: new Date(Date.now() - 1000).toISOString() },
      },
    });
    process.env.GOOGLE_CLIENT_ID = 'cid';
    process.env.GOOGLE_CLIENT_SECRET = 'cs';
    const fetchMock = jest.fn()
      .mockResolvedValueOnce(jsonResponse(400, { error: 'bad_token' }, false)) // refresh denied
      .mockResolvedValueOnce(jsonResponse(403, { error: { message: 'stale token' } }, false));
    global.fetch = fetchMock;
    const res = await svc.listReviews(T, B);
    expect(res.status).toBe('PERMISSION_DENIED'); // real 403 surfaced, not fabricated
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('publish review reply without approval -> APPROVAL_REQUIRED, zero Google calls', async () => {
    const reviewRow = { id: 'rr1', externalId: 'r1', aiReplyDraft: 'Hello, thanks!', aiReplyApproved: false, response: null };
    const { svc, calls } = makeService({ gbp: { id: 'g', credentials: CRED_OK }, review: reviewRow });
    const fetchMock = jest.fn();
    global.fetch = fetchMock;
    const res = await svc.publishReviewReply(T, B, 'r1');
    expect(res.status).toBe('APPROVAL_REQUIRED');
    expect(res.approved).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(calls.reviewUpdate).not.toHaveBeenCalled();
  });

  it('publish review reply with approval + 200 -> PUBLISHED, marks response, two Google calls (lookup + reply)', async () => {
    const reviewRow = { id: 'rr1', externalId: 'r1', aiReplyDraft: 'Hello, thanks!', aiReplyApproved: true, response: null };
    const { svc, calls } = makeService({ gbp: { id: 'g', credentials: CRED_OK }, review: reviewRow });
    // Call 1: live review lookup (returns the machine-given reviewReplyUrl).
    // Call 2: the reply POST to that URL.
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, {
        reviews: [
          { name: 'accounts/acc1/locations/loc1/reviews/r1', reviewId: 'r1', reviewReplyUrl: 'https://mybusiness.googleapis.com/v4/accounts/acc1/locations/loc1/reviews/r1:reply' },
        ],
      }))
      .mockResolvedValueOnce(jsonResponse(200, { name: 'accounts/acc1/locations/loc1/reviews/r1' }));
    global.fetch = fetchMock;
    const res = await svc.publishReviewReply(T, B, 'r1');
    expect(res.status).toBe('PUBLISHED');
    expect(res.approved).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(calls.reviewUpdate).toHaveBeenCalledTimes(1);
    expect(calls.reviewUpdate.mock.calls[0][0].data).toMatchObject({ response: 'Hello, thanks!', aiReplyDraft: null });
  });

  it('publish review reply with no replyUrl returned -> ENDPOINT_UNAVAILABLE, no content sent', async () => {
    const reviewRow = { id: 'rr1', externalId: 'r1', aiReplyDraft: 'Hello, thanks!', aiReplyApproved: true, response: null };
    const { svc, calls } = makeService({ gbp: { id: 'g', credentials: CRED_OK }, review: reviewRow });
    // The live lookup has no reviewReplyUrl (already answered / write API off).
    const fetchMock = jest.fn().mockResolvedValue(jsonResponse(200, { reviews: [{ reviewId: 'r1' }] }));
    global.fetch = fetchMock;
    const res = await svc.publishReviewReply(T, B, 'r1');
    expect(res.status).toBe('ENDPOINT_UNAVAILABLE');
    expect(res.published).toBe(false);
    expect(calls.reviewUpdate).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('publish post without approval -> APPROVAL_REQUIRED, zero Google calls', async () => {
    const postRow = { id: 'p1', status: 'DRAFT', content: 'Open today' };
    const { svc, calls } = makeService({ gbp: { id: 'g', credentials: CRED_OK }, post: postRow });
    const fetchMock = jest.fn();
    global.fetch = fetchMock;
    const res = await svc.publishPost(T, B, 'p1');
    expect(res.status).toBe('APPROVAL_REQUIRED');
    expect(res.approved).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(calls.postUpdate).not.toHaveBeenCalled();
  });

  it('patchProfileFields with no values -> NOOP, zero Google calls', async () => {
    const { svc } = makeService({ gbp: { id: 'g', credentials: CRED_OK } });
    const fetchMock = jest.fn();
    global.fetch = fetchMock;
    const res = await svc.patchProfileFields(T, B, { website: '', primaryPhone: undefined, description: '   ' });
    expect(res.status).toBe('NOOP');
    expect(res.applied).toBe(false);
    expect(res.fields).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('patchProfileFields not connected -> TOKEN_UNAVAILABLE, zero Google calls', async () => {
    const { svc } = makeService(); // no GBP integration row
    const fetchMock = jest.fn();
    global.fetch = fetchMock;
    const res = await svc.patchProfileFields(T, B, { website: 'https://x.example' });
    expect(res.status).toBe('TOKEN_UNAVAILABLE');
    expect(res.applied).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('patchProfileFields 200 -> APPLIED, PATCH v4 with updateMask = exactly the fields set', async () => {
    const { svc } = makeService({ gbp: { id: 'g', credentials: CRED_OK } });
    const fetchMock = jest.fn().mockResolvedValue(jsonResponse(200, { name: 'accounts/acc1/locations/loc1' }));
    global.fetch = fetchMock;
    const res = await svc.patchProfileFields(T, B, { website: 'https://x.example', primaryPhone: '+1-555-0100' });
    expect(res.status).toBe('APPLIED');
    expect(res.applied).toBe(true);
    expect(res.fields).toEqual(['businessInformation.website', 'businessInformation.primaryPhone']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, opts] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('mybusiness.googleapis.com/v4/accounts/acc1/locations/loc1');
    // updateMask lists ONLY the provided fields (description was not supplied).
    expect(String(url)).toContain('updateMask=businessInformation.website%2CbusinessInformation.primaryPhone');
    expect(opts.method).toBe('PATCH');
    const body = JSON.parse(opts.body);
    expect(body).toEqual({ businessInformation: { website: 'https://x.example', primaryPhone: '+1-555-0100' } });
    expect(body.description).toBeUndefined();
  });

  it('patchProfileFields 403 -> PERMISSION_DENIED, nothing written', async () => {
    const { svc } = makeService({ gbp: { id: 'g', credentials: CRED_OK } });
    global.fetch = jest.fn().mockResolvedValue(jsonResponse(403, { error: { code: 403 } }, false));
    const res = await svc.patchProfileFields(T, B, { description: 'We help pets look great.' });
    expect(res.status).toBe('PERMISSION_DENIED');
    expect(res.applied).toBe(false);
  });

  // ── listPosts (the write-path read-back) ───────────────────────────────
  it('listPosts not connected -> TOKEN_UNAVAILABLE, zero Google calls', async () => {
    const { svc } = makeService(); // no GBP integration row
    const fetchMock = jest.fn();
    global.fetch = fetchMock;
    const res = await svc.listPosts(T, B);
    expect(res.connected).toBe(false);
    expect(res.status).toBe('TOKEN_UNAVAILABLE');
    expect(res.posts).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('listPosts 200 -> maps STANDARD text + OFFER headline + EVENT headline; total from totalSize', async () => {
    const { svc } = makeService({ gbp: GBP_CONNECTED });
    global.fetch = jest.fn().mockResolvedValue(
      jsonResponse(200, {
        totalSize: 3,
        localPosts: [
          { name: 'accounts/acc1/locations/loc1/localPosts/lp1', topicType: 'STANDARD', status: 'PUBLISHED', text: { text: 'Open late Friday' } },
          { name: 'accounts/acc1/locations/loc1/localPosts/lp2', topicType: 'OFFER', status: 'PUBLISHED', offer: { headline: '20% off grooming' } },
          { name: 'accounts/acc1/locations/loc1/localPosts/lp3', topicType: 'EVENT', status: 'DRAFT', event: { headline: 'Open house' } },
        ],
      }),
    );
    const res = await svc.listPosts(T, B);
    expect(res.status).toBe('OK');
    expect(res.total).toBe(3);
    expect(res.posts).toEqual([
      { externalId: 'lp1', topicType: 'STANDARD', status: 'PUBLISHED', text: 'Open late Friday' },
      { externalId: 'lp2', topicType: 'OFFER', status: 'PUBLISHED', text: '20% off grooming' },
      { externalId: 'lp3', topicType: 'EVENT', status: 'DRAFT', text: 'Open house' },
    ]);
  });

  it('listPosts 200 with no totalSize -> total falls back to the page length (never invented)', async () => {
    const { svc } = makeService({ gbp: GBP_CONNECTED });
    global.fetch = jest.fn().mockResolvedValue(
      jsonResponse(200, { localPosts: [{ name: 'accounts/acc1/locations/loc1/localPosts/lp1', topicType: 'STANDARD', text: { text: 'Hi' } }] }),
    );
    const res = await svc.listPosts(T, B);
    expect(res.status).toBe('OK');
    expect(res.total).toBe(1);
    expect(res.posts[0].text).toBe('Hi');
  });

  it('listPosts 403 -> PERMISSION_DENIED; 404 -> ENDPOINT_UNAVAILABLE', async () => {
    const a = makeService({ gbp: GBP_CONNECTED });
    global.fetch = jest.fn().mockResolvedValue(jsonResponse(403, { error: {} }, false));
    expect((await a.svc.listPosts(T, B)).status).toBe('PERMISSION_DENIED');
    const b = makeService({ gbp: GBP_CONNECTED });
    global.fetch = jest.fn().mockResolvedValue(jsonResponse(404, { error: {} }, false));
    expect((await b.svc.listPosts(T, B)).status).toBe('ENDPOINT_UNAVAILABLE');
  });

  it('listPosts hits the v4 localPosts host (the read-back target of publishPost)', async () => {
    const { svc } = makeService({ gbp: GBP_CONNECTED });
    const fetchMock = jest.fn().mockResolvedValue(jsonResponse(200, { localPosts: [] }));
    global.fetch = fetchMock;
    await svc.listPosts(T, B);
    expect(String(fetchMock.mock.calls[0][0])).toContain('mybusiness.googleapis.com/v4/accounts/acc1/locations/loc1/localPosts');
  });
});

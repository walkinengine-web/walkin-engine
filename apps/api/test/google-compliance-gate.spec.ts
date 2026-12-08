import { assertGbpConnectCompliance } from '../src/integrations/google-oauth.service';
import { ForbiddenException } from '@nestjs/common';

// B10 — the shared-Google-project proxy must be blocked for paid tenants
// unless the operator explicitly opts in. Pure function over a mock prisma.
function makePrisma(plan?: string | null) {
  return {
    client: {
      tenant: { findUnique: () => (plan === null ? null : { id: 't1', plan }) },
    },
  } as any;
}

const ENV_KEY = 'GOOGLE_GBP_SHARED_PROJECT_OPT_IN';
const savedEnv = process.env[ENV_KEY];

afterEach(() => {
  process.env[ENV_KEY] = savedEnv;
});

describe('B10 Google shared-project compliance gate', () => {
  it('allows a free/trial tenant (disclosed interim posture)', async () => {
    delete process.env[ENV_KEY];
    await expect(assertGbpConnectCompliance(makePrisma('FREE_TRIAL'), 't1', 'test')).resolves.toBeUndefined();
  });

  it('blocks a paid tenant when the opt-in is not set', async () => {
    delete process.env[ENV_KEY];
    await expect(assertGbpConnectCompliance(makePrisma('GROWTH'), 't1', 'test')).rejects.toThrow(ForbiddenException);
  });

  it('blocks each paid plan (STARTER/SCALE/ENTERPRISE)', async () => {
    delete process.env[ENV_KEY];
    for (const plan of ['STARTER', 'GROWTH', 'SCALE', 'ENTERPRISE']) {
      await expect(assertGbpConnectCompliance(makePrisma(plan), 't1', 'test')).rejects.toThrow(
        'GBP_CONNECT_BLOCKED',
      );
    }
  });

  it('allows a paid tenant only with the explicit operator opt-in', async () => {
    process.env[ENV_KEY] = 'true';
    await expect(assertGbpConnectCompliance(makePrisma('GROWTH'), 't1', 'test')).resolves.toBeUndefined();
  });

  it('treats a missing tenant row as NOT paid (unknown plan cannot be proven paid)', async () => {
    // The helper only blocks proven paid plans; an unknown tenant is handled
    // by the outer JWT/tenant-scope guards, not this gate.
    delete process.env[ENV_KEY];
    await expect(assertGbpConnectCompliance(makePrisma(null), 't-missing', 'test')).resolves.toBeUndefined();
  });
});

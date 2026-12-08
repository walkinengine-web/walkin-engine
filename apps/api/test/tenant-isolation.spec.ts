import { JwtAuthGuard } from '../src/auth/guards/jwt-auth.guard';
import { TenantGuard } from '../src/common/guards/tenant.guard';
import { Reflector } from '@nestjs/core';
import { UnauthorizedException } from '@nestjs/common';
import jwt from 'jsonwebtoken';

/**
 * The tenant-isolation invariant: the JWT is the single source of truth for
 * tenancy. Client-supplied X-Tenant / X-Business headers (populated by
 * TenantMiddleware) can only select resources inside the caller's OWN tenant;
 * any value pointing at a different tenant is neutralized. These tests lock
 * that down for both guards, which must agree.
 */
const SECRET = 'test-secret';
const REFLECTOR = new Reflector();

function sign(tenantId: string) {
  return jwt.sign({ tenantId }, SECRET, { algorithm: 'HS256' } as any);
}

// A minimal ExecutionContext: the guards only read the handler/class (for the
// @Public reflection) and the HTTP request.
function ctx(request: any, handler: unknown = async () => {}, cls: unknown = {}) {
  return {
    getHandler: () => handler,
    getClass: () => cls,
    switchToHttp: () => ({ getRequest: () => request }),
  } as any;
}

function makeJwtGuard() {
  const token = sign('tenantA');
  const request: any = {
    headers: { authorization: `Bearer ${token}` },
    // Client spoofed a foreign tenant via headers:
    tenant: { id: 'tenantB' },
    business: { id: 'bizB', tenantId: 'tenantB' },
  };
  const guard = new JwtAuthGuard(REFLECTOR);
  return { guard, request };
}

beforeAll(() => {
  process.env.AUTH_SECRET = SECRET;
});

describe('JwtAuthGuard (runs first)', () => {
  test('missing token is rejected before any tenant logic', () => {
    const guard = new JwtAuthGuard(REFLECTOR);
    const request = { headers: {} };
    // canActivate throws synchronously on a missing token.
    expect(() => guard.canActivate(ctx(request))).toThrow(UnauthorizedException);
  });

  test('a foreign-tenant header value is neutralized; the caller stays scoped to their own tenant', async () => {
    const { guard, request } = makeJwtGuard();
    await guard.canActivate(ctx(request));

    // The JWT wins: caller is tenantA. The spoofed tenantB objects are gone.
    expect(request.user.tenantId).toBe('tenantA');
    expect(request.tenantId).toBe('tenantA');
    expect(request.tenant).toBeUndefined();
    expect(request.business).toBeUndefined();
  });

  test('a header value that belongs to the caller own tenant is preserved', async () => {
    const guard = new JwtAuthGuard(REFLECTOR);
    const request = {
      headers: { authorization: `Bearer ${sign('tenantA')}` },
      tenant: { id: 'tenantA' },
      business: { id: 'bizA', tenantId: 'tenantA' },
    };
    await guard.canActivate(ctx(request));
    expect(request.tenant).toEqual({ id: 'tenantA' });
    expect(request.business).toEqual({ id: 'bizA', tenantId: 'tenantA' });
  });
});

describe('TenantGuard (runs after JwtAuthGuard has populated request.user)', () => {
  test('neutralizes a foreign tenant/business and re-scopes to the JWT tenant', async () => {
    // Simulate the downstream state: user already set by the JWT guard, but a
    // stale foreign tenant/business slipped through.
    const request: any = {
      user: { tenantId: 'tenantA' },
      tenant: { id: 'tenantB' },
      business: { id: 'bizB', tenantId: 'tenantB' },
    };
    const guard = new TenantGuard(REFLECTOR);
    await guard.canActivate(ctx(request));

    expect(request.tenant).toBeUndefined();
    expect(request.business).toBeUndefined();
    expect(request.tenantId).toBe('tenantA');
  });

  test('leaves a well-formed own-tenant context untouched', async () => {
    const request: any = {
      user: { tenantId: 'tenantA' },
      tenant: { id: 'tenantA' },
      business: { id: 'bizA', tenantId: 'tenantA' },
      tenantId: undefined,
    };
    const guard = new TenantGuard(REFLECTOR);
    await guard.canActivate(ctx(request));
    expect(request.tenant).toEqual({ id: 'tenantA' });
    expect(request.business).toEqual({ id: 'bizA', tenantId: 'tenantA' });
    expect(request.tenantId).toBe('tenantA');
  });
});

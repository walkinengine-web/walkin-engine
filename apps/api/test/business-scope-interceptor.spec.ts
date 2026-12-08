import { NotFoundException } from '@nestjs/common';
import { of } from 'rxjs';
import { BusinessScopeInterceptor } from '../src/common/interceptors/business-scope.interceptor';

// FD-06/07/08: tenant B could write keywords/reports/tasks against tenant A's
// businessId (body-supplied). The interceptor 404s any foreign businessId.
const owned = new Set(['bizA']); // owned by tenant A
const prisma: any = {
  client: { business: { findFirst: jest.fn(async ({ where }) => (where.tenantId === 'A' && owned.has(where.id) ? { id: where.id } : null)) } },
};
const ctx = (req: any): any => ({ getType: () => 'http', switchToHttp: () => ({ getRequest: () => req }) });
const next = { handle: () => of('handled') };
const ic = new BusinessScopeInterceptor(prisma);

describe('BusinessScopeInterceptor', () => {
  test('own businessId in body/query/params passes', async () => {
    await expect(ic.intercept(ctx({ tenantId: 'A', user: { role: 'TENANT_ADMIN' }, body: { businessId: 'bizA' }, query: { businessId: 'bizA' }, params: { businessId: 'bizA' } }), next)).resolves.toBeDefined();
  });
  test('foreign businessId in body → 404 before the handler', async () => {
    await expect(ic.intercept(ctx({ tenantId: 'B', user: { role: 'TENANT_ADMIN' }, body: { businessId: 'bizA' }, query: {}, params: {} }), next)).rejects.toBeInstanceOf(NotFoundException);
  });
  test('foreign businessId in query or params → 404', async () => {
    await expect(ic.intercept(ctx({ tenantId: 'B', user: {}, body: {}, query: { businessId: 'bizA' }, params: {} }), next)).rejects.toBeInstanceOf(NotFoundException);
    await expect(ic.intercept(ctx({ tenantId: 'B', user: {}, body: {}, query: {}, params: { businessId: 'bizA' } }), next)).rejects.toBeInstanceOf(NotFoundException);
  });
  test('public route (no tenantId) and SUPER_ADMIN are not blocked', async () => {
    await expect(ic.intercept(ctx({ body: { businessId: 'bizA' }, query: {}, params: {} }), next)).resolves.toBeDefined();
    await expect(ic.intercept(ctx({ tenantId: 'X', user: { role: 'SUPER_ADMIN' }, body: { businessId: 'bizA' }, query: {}, params: {} }), next)).resolves.toBeDefined();
  });
});

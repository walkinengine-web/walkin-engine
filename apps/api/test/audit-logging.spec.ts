import { AuditService, AuditType } from '../src/audit/audit.service';

// P1.10 — audit logging: tenant-scoped + secret redaction.
function makeDb() {
  const events: any[] = [];
  const prisma: any = {
    client: {
      event: {
        create: jest.fn(async ({ data }: any) => {
          const row = { id: `evt_${events.length + 1}`, createdAt: new Date(), processedAt: null, ...data };
          events.push(row);
          return row;
        }),
        findMany: jest.fn(async ({ where, take, skip }: any) => {
          let rows = events;
          if (where?.tenantId) rows = rows.filter((e) => e.tenantId === where.tenantId);
          if (where?.type?.startsWith) rows = rows.filter((e) => e.type.startsWith(where.type.startsWith));
          if (where?.businessId) rows = rows.filter((e) => e.businessId === where.businessId);
          return rows.slice(skip ?? 0, (skip ?? 0) + (take ?? 10));
        }),
        count: jest.fn(async ({ where }: any) => {
          let rows = events;
          if (where?.tenantId) rows = rows.filter((e) => e.tenantId === where.tenantId);
          return rows.length;
        }),
      },
    },
  };
  return { svc: new AuditService(prisma), events };
}

describe('AuditService (P1.10)', () => {
  it('records an event tenant-scoped and REDACTS secret fields in the payload', async () => {
    const { svc, events } = makeDb();
    await svc.record({
      tenantId: 'T1',
      type: 'AUDIT:CREDENTIAL_CHANGE' as AuditType,
      source: 'google-oauth',
      businessId: 'b1',
      payload: {
        accessToken: 'ya29.a0AfH6SMNA-plaintext-secret',
        refreshToken: '1//10-refresh-secret',
        apiKey: 'sk-super-secret',
        password: 'hunter2',
        scope: 'business.manage',
        googleEmail: 'owner@example.com',
        nested: { clientSecret: 'nested-secret', safeField: 'kept' },
      },
    });

    const row = events[0];
    expect(row.tenantId).toBe('T1');
    expect(row.type).toBe('AUDIT:CREDENTIAL_CHANGE');
    // Top-level secrets redacted.
    expect(row.payload.accessToken).toBe('<redacted>');
    expect(row.payload.refreshToken).toBe('<redacted>');
    expect(row.payload.apiKey).toBe('<redacted>');
    expect(row.payload.password).toBe('<redacted>');
    // Non-secret fields preserved.
    expect(row.payload.scope).toBe('business.manage');
    expect(row.payload.googleEmail).toBe('owner@example.com');
    // Nested secrets redacted too.
    expect(row.payload.nested.clientSecret).toBe('<redacted>');
    expect(row.payload.nested.safeField).toBe('kept');
  });

  it('the read API is tenant-scoped: T2 never sees T1\'s events', async () => {
    const { svc } = makeDb();
    await svc.record({ tenantId: 'T1', type: 'AUDIT:WEBHOOK', source: 'billing', payload: { eventKey: 'evt_1' } });
    await svc.record({ tenantId: 'T2', type: 'AUDIT:WEBHOOK', source: 'billing', payload: { eventKey: 'evt_2' } });

    const t1 = await svc.list('T1', { typePrefix: 'AUDIT:' });
    expect(t1.total).toBe(1);
    expect((t1.events[0].payload as any).eventKey).toBe('evt_1');

    const t2 = await svc.list('T2', { typePrefix: 'AUDIT:' });
    expect(t2.total).toBe(1);
    expect((t2.events[0].payload as any).eventKey).toBe('evt_2'); // T2 never sees T1's
  });

  it('never throws when the underlying write fails (audit is best-effort)', async () => {
    const prisma: any = {
      client: {
        event: {
          create: jest.fn(async () => {
            throw new Error('db down');
          }),
        },
      },
    };
    const svc = new AuditService(prisma);
    await expect(
      svc.record({ tenantId: 'T1', type: 'AUDIT:BILLING', source: 'billing', payload: { x: 1 } }),
    ).resolves.toBeUndefined(); // swallowed, not fatal
  });
});

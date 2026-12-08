import { MockCrmProvider, MockNotificationProvider } from '../src/integrations/crm-notification-providers';

const T = 't1';
const B = 'b1';

function makePrisma() {
  const crmLead = { create: jest.fn().mockResolvedValue({ id: 'lead-1' }) };
  const notification = { create: jest.fn().mockResolvedValue({ id: 'notif-1' }) };
  const prisma: any = { client: { crmLead, notification } };
  return { prisma, crmLead, notification };
}

describe('#7 CRM + Notification labeled-mock providers', () => {
  afterEach(() => jest.clearAllMocks());

  it('labels itself as a mock (not configured, never live)', () => {
    const crm = new MockCrmProvider(makePrisma().prisma);
    const notif = new MockNotificationProvider(makePrisma().prisma);
    expect(crm.isConfigured()).toBe(false);
    expect(notif.isConfigured()).toBe(false);
    expect(crm.name).toContain('mock');
    expect(notif.name).toContain('mock');
  });

  it('persists a real tenant-scoped CrmLead row when a business is present (no external call)', async () => {
    const { prisma, crmLead } = makePrisma();
    const crm = new MockCrmProvider(prisma);
    const res = await crm.upsertLead(T, B, { name: 'Walk-in Joe', email: 'joe@x.com', source: 'AGENT' });

    expect(res.live).toBe(false);
    expect(res.persisted).toBe(true);
    expect(res.externalId).toBe('lead-1');
    expect(res.note).toMatch(/mock|no external/i);
    // The row that was written is strictly tenant + business scoped.
    expect(crmLead.create).toHaveBeenCalledTimes(1);
    const data = crmLead.create.mock.calls[0][0].data;
    expect(data.tenantId).toBe(T);
    expect(data.businessId).toBe(B);
    expect(data.source).toBe('AGENT');
  });

  it('does NOT invent a lead when no business is attached', async () => {
    const { prisma, crmLead } = makePrisma();
    const crm = new MockCrmProvider(prisma);
    const res = await crm.upsertLead(T, undefined, { name: 'Ghost' });
    expect(res.persisted).toBe(false);
    expect(crmLead.create).not.toHaveBeenCalled();
    expect(res.note).toMatch(/no business|no external/i);
  });

  it('honestly reports no delivery when no recipient user is supplied', async () => {
    const { prisma, notification } = makePrisma();
    const notif = new MockNotificationProvider(prisma);
    const res = await notif.send(T, { channel: 'WHATSAPP', message: 'Hi', type: 'WHATSAPP' });
    expect(res.live).toBe(false);
    expect(res.delivered).toBe(false);
    expect(res.persisted).toBe(false);
    expect(notification.create).not.toHaveBeenCalled();
    expect(res.note).toMatch(/no external|nothing was sent/i);
  });

  it('stores an in-app Notification row when a concrete recipient user is supplied', async () => {
    const { prisma, notification } = makePrisma();
    const notif = new MockNotificationProvider(prisma);
    const res = await notif.send(T, { userId: 'u1', businessId: B, channel: 'WHATSAPP', message: 'Hi', type: 'WHATSAPP' });
    expect(res.live).toBe(false);
    expect(res.delivered).toBe(false);
    expect(res.persisted).toBe(true);
    expect(notification.create).toHaveBeenCalledTimes(1);
    const data = notification.create.mock.calls[0][0].data;
    expect(data.tenantId).toBe(T);
    expect(data.userId).toBe('u1');
    expect(data.channel).toBe('WHATSAPP');
    expect(res.note).toMatch(/mock|no external/i);
  });
});

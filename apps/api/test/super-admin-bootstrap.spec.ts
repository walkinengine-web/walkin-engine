import { SuperAdminBootstrapService } from '../src/bootstrap/super-admin-bootstrap.service';

function clientMock() {
  // PrismaService exposes the Prisma client under `.client` — mirror that shape.
  return {
    user: {
      findFirst: jest.fn(async () => null),
      create: jest.fn(async (a: any) => ({ id: 'new-admin', ...a.data })),
    },
    tenant: {
      upsert: jest.fn(async () => ({ id: 't-admin', slug: 'platform-admin' })),
    },
    tenantMember: {
      create: jest.fn(async (a: any) => a),
    },
    event: {
      create: jest.fn(async () => ({})),
    },
  };
}

function serviceWith(env: { SUPER_ADMIN_EMAIL?: string; SUPER_ADMIN_PASSWORD?: string }) {
  const client = clientMock();
  const prisma = { client };
  const config = { get: (k: string, d?: string) => env[k] ?? d };
  return {
    svc: new SuperAdminBootstrapService(prisma as any, config as any),
    client,
  };
}

describe('SuperAdminBootstrapService — first-admin bootstrap', () => {
  it('is a no-op when the env vars are unset (dev default path)', async () => {
    const { svc, client } = serviceWith({});
    await svc.onApplicationBootstrap();
    expect(client.user.create).not.toHaveBeenCalled();
    expect(client.tenant.upsert).not.toHaveBeenCalled();
  });

  it('is a no-op when the password is too short', async () => {
    const { svc, client } = serviceWith({ SUPER_ADMIN_EMAIL: 'admin@x.com', SUPER_ADMIN_PASSWORD: 'short' });
    await svc.onApplicationBootstrap();
    expect(client.user.create).not.toHaveBeenCalled();
  });

  it('creates a SUPER_ADMIN user + platform tenant + member row when configured', async () => {
    const { svc, client } = serviceWith({ SUPER_ADMIN_EMAIL: 'admin@platform.com', SUPER_ADMIN_PASSWORD: ('x'.repeat(20)) });
    await svc.onApplicationBootstrap();
    expect(client.user.create).toHaveBeenCalledTimes(1);
    const userArg = client.user.create.mock.calls[0][0].data;
    expect(userArg.role).toBe('SUPER_ADMIN');
    expect(userArg.email).toBe('admin@platform.com');
    expect(userArg.hashedPassword).toMatch(/^\$2[aby]\$/); // bcrypt hash, not plaintext
    expect(client.tenantMember.create).toHaveBeenCalledTimes(1);
  });

  it('never creates a second SUPER_ADMIN when one already exists', async () => {
    const { svc, client } = serviceWith({ SUPER_ADMIN_EMAIL: 'admin@platform.com', SUPER_ADMIN_PASSWORD: ('x'.repeat(20)) });
    client.user.findFirst.mockResolvedValueOnce({ id: 'first', email: 'first@admin.com' });
    await svc.onApplicationBootstrap();
    expect(client.user.create).not.toHaveBeenCalled();
  });

  it('survives a failed audit write (best-effort)', async () => {
    const { svc, client } = serviceWith({ SUPER_ADMIN_EMAIL: 'admin@platform.com', SUPER_ADMIN_PASSWORD: ('x'.repeat(20)) });
    client.event.create.mockRejectedValue(new Error('db down'));
    await expect(svc.onApplicationBootstrap()).resolves.toBeUndefined();
    expect(client.user.create).toHaveBeenCalledTimes(1);
  });
});

import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../database/prisma.service';

/**
 * First-super-admin bootstrap.
 *
 * The admin console (`/admin/*`) is SUPER_ADMIN-gated, but no supported
 * in-band path could ever CREATE the first SUPER_ADMIN: the role-changing
 * admin endpoint is itself SUPER_ADMIN-gated (chicken-and-egg), and public
 * registration is now locked to TENANT_ADMIN. This closes the gap with an
 * explicit, env-driven bootstrap:
 *
 *   SUPER_ADMIN_EMAIL + SUPER_ADMIN_PASSWORD  (both set)
 *
 * On boot, if a SUPER_ADMIN user does not exist yet, one is created with
 * exactly those credentials (own platform tenant, `platform-admin` member
 * row). If one already exists the service is a no-op — it never overrides
 * or duplicates. In dev environments where the vars are unset it simply
 * does nothing, so local dev stays untouched.
 *
 * Audit: a SUPER_ADMIN_BOOTSTRAP event is recorded on the admin tenant so
 * the creation is inspectable via the existing audit trail.
 */
@Injectable()
export class SuperAdminBootstrapService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SuperAdminBootstrapService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap() {
    const email = (this.config.get('SUPER_ADMIN_EMAIL', '') || '').trim();
    const password = this.config.get('SUPER_ADMIN_PASSWORD', '') || '';
    if (!email || !password || password.length < 12) {
      return; // not configured — nothing to do (dev default path)
    }

    // Already bootstrapped? Never create a second super admin.
    const existingAdmin = await this.prisma.client.user.findFirst({ where: { role: 'SUPER_ADMIN' } });
    if (existingAdmin) {
      this.logger.log(`Super-admin bootstrap: skipped — SUPER_ADMIN user already exists (${existingAdmin.email}).`);
      return;
    }

    // A dedicated platform tenant so the admin has a valid tenant scope
    // (guards/interceptors expect a tenantId on the token).
    const tenant = await this.prisma.client.tenant.upsert({
      where: { slug: 'platform-admin' },
      update: {},
      create: {
        name: 'Platform Admin',
        slug: 'platform-admin',
        plan: 'ENTERPRISE',
        status: 'ACTIVE',
        limits: { maxBusinesses: 0, maxAgents: 0, maxTasksPerDay: 0, features: [] },
      },
    });

    const hashed = await bcrypt.hash(password, 12);
    const user = await this.prisma.client.user.create({
      data: {
        tenantId: tenant.id,
        email,
        hashedPassword: hashed,
        firstName: 'Platform',
        lastName: 'Admin',
        role: 'SUPER_ADMIN',
        status: 'ACTIVE',
        emailVerified: true,
        emailVerifiedAt: new Date(),
      },
    });

    await this.prisma.client.tenantMember.create({
      data: { tenantId: tenant.id, userId: user.id, role: 'SUPER_ADMIN', permissions: ['*'] },
    });

    // Audit (best-effort — never fail boot on the audit write).
    this.prisma.client.event
      .create({
        data: {
          tenantId: tenant.id,
          type: 'SUPER_ADMIN_BOOTSTRAP',
          source: 'bootstrap',
          payload: { userId: user.id, email },
        },
      })
      .catch(() => undefined);

    this.logger.log(`Super-admin bootstrap: created SUPER_ADMIN user "${email}" (tenant ${tenant.slug}).`);
  }
}

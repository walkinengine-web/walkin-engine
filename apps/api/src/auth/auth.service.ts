import { Injectable, UnauthorizedException, BadRequestException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../database/prisma.service';
import { RegisterDto } from './dto/register.dto';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly audit: AuditService,
  ) {}

  async validateAndLogin(loginDto: { email: string; password: string }) {
    if (!loginDto?.email || !loginDto?.password) {
      throw new UnauthorizedException('Email and password are required');
    }

    const user = await this.prisma.client.user.findUnique({
      where: { email: loginDto.email },
    });

    if (!user || !user.hashedPassword) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isPasswordValid = await bcrypt.compare(loginDto.password, user.hashedPassword);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Account is not active');
    }

    await this.prisma.client.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const tenantMember = await this.prisma.client.tenantMember.findFirst({
      where: { userId: user.id },
    });

    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      tenantId: tenantMember?.tenantId,
    };

    const accessToken = this.jwtService.sign(payload);
    const refreshToken = this.jwtService.sign(
      { sub: user.id, type: 'refresh' },
      { expiresIn: '30d' },
    );

    // Audit: successful login (non-fatal if audit write fails).
    if (tenantMember?.tenantId) {
      this.audit.record({
        tenantId: tenantMember.tenantId,
        type: 'AUDIT:LOGIN',
        source: 'auth',
        payload: {
          action: 'login',
          userId: user.id,
          role: user.role,
        },
      }).catch(() => {});
    }

    return {
      accessToken,
      refreshToken,
      user: { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName, role: user.role },
    };
  }

  async validateUser(payload: { sub: string; email: string; tenantId?: string }) {
    return this.prisma.client.user.findUnique({
      where: { id: payload.sub },
      include: {
        tenantMembers: {
          include: { tenant: true },
        },
      },
    });
  }

  async register(registerDto: RegisterDto) {
    const existing = await this.prisma.client.user.findUnique({
      where: { email: registerDto.email },
    });

    if (existing) {
      throw new BadRequestException('Email already registered');
    }

    const hashedPassword = await bcrypt.hash(registerDto.password, 12);

    const baseSlug =
      (registerDto.firstName || registerDto.email.split('@')[0] || 'tenant')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^(-)+|(-)+$/g, '');
    const slug = `${baseSlug || 'tenant'}-${Date.now().toString(36)}`;

    const tenant = await this.prisma.client.tenant.create({
      data: {
        name:
          [registerDto.firstName, registerDto.lastName].filter(Boolean).join(' ').trim() ||
          registerDto.email.split('@')[0] ||
          'My Business',
        slug,
        plan: 'FREE_TRIAL',
        status: 'TRIAL',
        limits: {
          maxBusinesses: 1,
          maxLocationsPerBusiness: 1,
          maxAgents: 5,
          maxTasksPerDay: 50,
          maxApiCallsPerDay: 100,
          maxStorageGB: 1,
          maxTeamMembers: 2,
          features: ['basic_seo', 'basic_reviews'],
        },
      },
    });

    const user = await this.prisma.client.user.create({
      data: {
        tenantId: tenant.id,
        email: registerDto.email,
        hashedPassword,
        firstName: registerDto.firstName || registerDto.email.split('@')[0] || 'User',
        lastName: registerDto.lastName || 'Walker',
        role: registerDto.role || 'TENANT_ADMIN',
        status: 'ACTIVE',
        emailVerified: true,
        emailVerifiedAt: new Date(),
      },
    });

    await this.prisma.client.tenantMember.create({
      data: {
        tenantId: tenant.id,
        userId: user.id,
        role: 'TENANT_ADMIN',
        permissions: ['*'],
      },
    });

    this.audit.record({
      tenantId: tenant.id,
      type: 'AUDIT:LOGIN',
      source: 'auth',
      payload: {
        action: 'register',
        userId: user.id,
        role: user.role,
      },
    }).catch(() => {});

    const token = this.jwtService.sign(
      { sub: user.id, email: user.email, role: user.role, tenantId: tenant.id },
      { expiresIn: '7d' },
    );
    const refreshToken = this.jwtService.sign(
      { sub: user.id, type: 'refresh' },
      { expiresIn: '30d' },
    );

    return {
      token,
      refreshToken,
      user: { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName, role: user.role, tenantId: tenant.id },
    };
  }

  async refreshToken(refreshToken: string) {
    let payload: { sub: string; type?: string; email?: string };
    try {
      payload = this.jwtService.verify(refreshToken) as any;
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }
    if (payload.type !== 'refresh') {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // Rebuild the full access-token payload from the DB. The refresh JWT only
    // carries { sub, type }, so signing it directly would drop `role` and
    // `tenantId` — which the tenant/roles guards on every downstream route
    // rely on. Look up the user and mirror validateAndLogin's claim shape.
    const user = await this.prisma.client.user.findUnique({
      where: { id: payload.sub },
      include: { tenantMembers: { select: { tenantId: true } } },
    });
    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const tenantMember = user.tenantMembers[0];
    const accessToken = this.jwtService.sign({
      sub: user.id,
      email: user.email,
      role: user.role,
      tenantId: tenantMember?.tenantId,
    });

    return { accessToken };
  }

  async logout(userId: string) {
    const member = await this.prisma.client.tenantMember.findFirst({ where: { userId } });
    if (member?.tenantId) {
      this.audit.record({
        tenantId: member.tenantId,
        type: 'AUDIT:LOGIN',
        source: 'auth',
        payload: { action: 'logout', userId },
      }).catch(() => {});
    }
    return { message: 'Logged out successfully' };
  }
}

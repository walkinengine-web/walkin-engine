import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AuthService } from './auth.service';
import { PrismaService } from '../database/prisma.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly authService: AuthService, private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.AUTH_SECRET || 'walkin-engine-secret-key-change-in-production',
    });
  }

  async validate(payload: { sub: string; email: string; role: string; tenantId?: string }) {
    const user = await this.authService.validateUser(payload);
    if (!user) {
      throw new UnauthorizedException();
    }

    let tenantId = payload.tenantId;
    if (!tenantId) {
      const member = await this.prisma.client.tenantMember.findFirst({
        where: { userId: user.id },
        select: { tenantId: true },
      });
      tenantId = member?.tenantId;
    }

    return {
      ...user,
      tenantId,
    };
  }
}

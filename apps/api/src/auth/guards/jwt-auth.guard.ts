import { Injectable, CanActivate, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import jwt from 'jsonwebtoken';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean | Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const token = request.headers.authorization?.split(' ')[1];

    if (!token) {
      throw new UnauthorizedException('Missing token');
    }

    try {
      const payload = jwt.verify(token, process.env.AUTH_SECRET || 'walkin-engine-secret-key-change-in-production') as any;
      request.user = payload;
      // Guarantee tenant scoping on every authenticated route. Some controllers
      // redeclare @UseGuards and skip the global TenantGuard, so resolve
      // tenantId here directly from the JWT payload.
      request.tenantId = payload.tenantId;

      // The JWT is the source of truth for tenancy. TenantMiddleware may have
      // populated request.tenant / request.business from client-supplied
      // X-Tenant-Slug / X-Business-Slug headers; neutralize any that don't
      // belong to the caller's own tenant to prevent cross-tenant access.
      if (request.tenant && request.tenant.id !== payload.tenantId) {
        request.tenant = undefined;
        request.business = undefined;
      }
      if (request.business && (request.business as any).tenantId !== payload.tenantId) {
        request.business = undefined;
      }
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }

    return true;
  }
}

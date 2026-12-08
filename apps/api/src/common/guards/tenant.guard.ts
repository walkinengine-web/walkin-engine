import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../../auth/decorators/public.decorator';

@Injectable()
export class TenantGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest();

    // Only runs after JwtAuthGuard has populated request.user.
    if (!request.user) return true;

    // The caller's tenant (from the JWT) is the single source of truth.
    // TenantMiddleware may have populated request.tenant / request.business from
    // client-supplied X-Tenant-Slug / X-Business-Slug headers; those can only
    // select resources inside the caller's own tenant, so any header value that
    // points at a different tenant is ignored to prevent cross-tenant access.
    const jwtTenantId = request.user.tenantId;

    if (request.tenant && request.tenant.id !== jwtTenantId) {
      request.tenant = undefined;
      request.business = undefined;
    }
    if (request.business && (request.business as any).tenantId !== jwtTenantId) {
      request.business = undefined;
    }

    // Always scope to the caller's own tenant. (Super admins may carry no
    // tenantId — leave undefined rather than throw.)
    request.tenantId = jwtTenantId ?? request.tenantId;

    return true;
  }
}

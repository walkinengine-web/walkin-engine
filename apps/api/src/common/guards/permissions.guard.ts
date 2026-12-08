import { Injectable, CanActivate, ExecutionContext, BadRequestException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';

const ROLE_HIERARCHY: Record<string, number> = {
  SUPER_ADMIN: 4,
  TENANT_ADMIN: 3,
  BUSINESS_ADMIN: 2,
  MEMBER: 1,
};

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user) {
      throw new BadRequestException('User not authenticated');
    }

    const userLevel = ROLE_HIERARCHY[user.role] || 0;

    const hasPermission = requiredPermissions.some(permission => {
      switch (permission) {
        case 'READ': return userLevel >= 1;
        case 'WRITE': return userLevel >= 2;
        case 'ADMIN': return userLevel >= 3;
        case 'SUPER_ADMIN': return user.role === 'SUPER_ADMIN';
        default: return false;
      }
    });

    if (!hasPermission) {
      throw new BadRequestException('Insufficient permissions');
    }

    return true;
  }
}

import { CallHandler, ExecutionContext, Injectable, NestInterceptor, NotFoundException } from '@nestjs/common';
import { Observable } from 'rxjs';
import { PrismaService } from '../../database/prisma.service';

/**
 * Tenant isolation for client-supplied business ids. Many routes take a
 * `businessId` from params, query or body and wrote rows against it without
 * checking ownership (e.g. tenant B could create keywords/reports/tasks on
 * tenant A's business). Runs after the guards, so `req.tenantId` is the JWT
 * tenant; any businessId not owned by that tenant → 404 before the handler.
 * SUPER_ADMIN is exempt (cross-tenant by design); public routes have no tenantId.
 */
@Injectable()
export class BusinessScopeInterceptor implements NestInterceptor {
  constructor(private readonly prisma: PrismaService) {}

  async intercept(ctx: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    if (ctx.getType() !== 'http') return next.handle();
    const req = ctx.switchToHttp().getRequest();
    const tenantId: string | undefined = req.tenantId;
    if (tenantId && req.user?.role !== 'SUPER_ADMIN') {
      const ids = new Set(
        [req.params?.businessId, req.query?.businessId, req.body?.businessId].filter(
          (v): v is string => typeof v === 'string' && v.length > 0,
        ),
      );
      for (const id of ids) {
        const owned = await this.prisma.client.business.findFirst({ where: { id, tenantId }, select: { id: true } });
        if (!owned) throw new NotFoundException('Business not found');
      }
    }
    return next.handle();
  }
}

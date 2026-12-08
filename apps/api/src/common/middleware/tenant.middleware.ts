import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class TenantMiddleware implements NestMiddleware {
  constructor(private readonly prisma: PrismaService) {}

  async use(req: Request, res: Response, next: NextFunction) {
    try {
      const tenantSlug = req.headers['x-tenant-slug'] as string || req.query.tenant as string;
      if (tenantSlug) {
        const tenant = await this.prisma.client.tenant.findUnique({
          where: { slug: tenantSlug },
          include: { _count: { select: { businesses: true, users: true } } },
        });
        if (tenant) {
          req.tenant = tenant;
        }
      }

      const businessSlug = req.headers['x-business-slug'] as string;
      if (businessSlug && req.tenant) {
        const business = await this.prisma.client.business.findFirst({
          where: { tenantId: req.tenant.id, slug: businessSlug },
          include: { integrations: true },
        });
        if (business) {
          req.business = business;
        }
      }

      next();
    } catch (error) {
      next(error);
    }
  }
}

declare module 'express-serve-static-core' {
  interface Request {
    tenantId?: string;
    tenant?: {
      id: string;
      name: string;
      slug: string;
      plan: string;
      status: string;
      limits: any;
      _count: { businesses: number; users: number };
    };
    business?: {
      id: string;
      name: string;
      slug: string;
      gbpSyncEnabled: boolean;
      integrations: any[];
    };
  }
}

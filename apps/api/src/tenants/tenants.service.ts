import { Injectable, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { CreateTenantDto, UpdateTenantDto } from './dto/create-tenant.dto';
import { ApiResponseBuilder } from '../common/utils/api-response';
import { TenantStatus, TenantPlan } from '@walkin/shared';

@Injectable()
export class TenantsService {
  constructor(private readonly prisma: PrismaService) {}

  async createTenant(createTenantDto: CreateTenantDto) {
    const existing = await this.prisma.client.tenant.findUnique({
      where: { slug: createTenantDto.slug },
    });

    if (existing) {
      throw new ConflictException('Tenant with this slug already exists');
    }

    const plan = createTenantDto.plan || 'FREE_TRIAL';
    const limits = this.getPlanLimits(plan);

    const tenant = await this.prisma.client.tenant.create({
      data: {
        name: createTenantDto.name,
        slug: createTenantDto.slug,
        plan,
        limits,
      },
    });

    return ApiResponseBuilder.success(tenant, 'Tenant created successfully');
  }

  async getAllTenants(page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const [tenants, total] = await Promise.all([
      this.prisma.client.tenant.findMany({
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          _count: {
            select: {
              businesses: true,
              users: true,
              agents: true,
              tasks: true,
            },
          },
        },
      }),
      this.prisma.client.tenant.count(),
    ]);

    return ApiResponseBuilder.paginated(tenants, page, limit, total);
  }

  async getTenantById(id: string) {
    const tenant = await this.prisma.client.tenant.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            businesses: true,
            users: true,
            agents: true,
            tasks: true,
          },
        },
      },
    });

    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }

    return ApiResponseBuilder.success(tenant);
  }

  async getTenantBySlug(slug: string) {
    const tenant = await this.prisma.client.tenant.findUnique({
      where: { slug },
      include: {
        _count: {
          select: {
            businesses: true,
            users: true,
            agents: true,
            tasks: true,
          },
        },
      },
    });

    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }

    return ApiResponseBuilder.success(tenant);
  }

  async updateTenant(id: string, updateTenantDto: UpdateTenantDto) {
    await this.ensureTenantExists(id);

    const tenant = await this.prisma.client.tenant.update({
      where: { id },
      data: {
        ...(updateTenantDto.name && { name: updateTenantDto.name }),
        ...(updateTenantDto.status && { status: updateTenantDto.status }),
      },
    });

    return ApiResponseBuilder.success(tenant, 'Tenant updated successfully');
  }

  async deleteTenant(id: string) {
    await this.ensureTenantExists(id);

    await this.prisma.client.tenant.delete({
      where: { id },
    });

    return ApiResponseBuilder.success(null, 'Tenant deleted successfully');
  }

  async updateTenantStatus(id: string, status: string) {
    await this.ensureTenantExists(id);

    const tenant = await this.prisma.client.tenant.update({
      where: { id },
      data: { status },
    });

    return ApiResponseBuilder.success(tenant, 'Tenant status updated successfully');
  }

  async getTenantUsage(tenantId: string) {
    await this.ensureTenantExists(tenantId);

    const tenant = await this.prisma.client.tenant.findUnique({
      where: { id: tenantId },
    });

    const usage = await this.prisma.client.usageRecord.groupBy({
      by: ['recordType'],
      where: { tenantId },
      _sum: { amount: true },
    });

    return ApiResponseBuilder.success({ tenant, usage });
  }

  private async ensureTenantExists(id: string) {
    const tenant = await this.prisma.client.tenant.findUnique({
      where: { id },
    });
    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }
    return tenant;
  }

  private getPlanLimits(plan: string): any {
    const limits: Record<string, any> = {
      FREE_TRIAL: { maxBusinesses: 1, maxLocationsPerBusiness: 1, maxAgents: 5, maxTasksPerDay: 50, maxApiCallsPerDay: 100, maxStorageGB: 1, maxTeamMembers: 2, features: ['basic_seo', 'basic_reviews'] },
      STARTER: { maxBusinesses: 1, maxLocationsPerBusiness: 3, maxAgents: 10, maxTasksPerDay: 200, maxApiCallsPerDay: 500, maxStorageGB: 5, maxTeamMembers: 5, features: ['basic_seo', 'basic_reviews', 'gbp_posts', 'basic_reports'] },
      GROWTH: { maxBusinesses: 3, maxLocationsPerBusiness: 10, maxAgents: 20, maxTasksPerDay: 1000, maxApiCallsPerDay: 5000, maxStorageGB: 20, maxTeamMembers: 15, features: ['all_seo', 'all_reviews', 'gbp_posts', 'competitor_intel', 'advanced_reports', 'whatsapp', 'crm'] },
      SCALE: { maxBusinesses: 10, maxLocationsPerBusiness: 50, maxAgents: 20, maxTasksPerDay: 10000, maxApiCallsPerDay: 50000, maxStorageGB: 100, maxTeamMembers: 50, features: ['all_features', 'priority_support', 'custom_agents', 'api_access'] },
      ENTERPRISE: { maxBusinesses: 999, maxLocationsPerBusiness: 999, maxAgents: 20, maxTasksPerDay: 999999, maxApiCallsPerDay: 999999, maxStorageGB: 999, maxTeamMembers: 999, features: ['all_features', 'dedicated_support', 'custom_development', 'sla'] },
    };
    return limits[plan] || limits.FREE_TRIAL;
  }
}

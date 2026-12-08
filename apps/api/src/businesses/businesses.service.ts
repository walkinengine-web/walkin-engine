import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { CreateBusinessDto, UpdateBusinessDto } from './dto/create-business.dto';
import { ApiResponseBuilder } from '../common/utils/api-response';
import { maskBusinessRows } from '../common/utils/integration-secrets';

@Injectable()
export class BusinessesService {
  constructor(private readonly prisma: PrismaService) {}

  async getBusinesses(tenantId: string, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const [businesses, total] = await Promise.all([
      this.prisma.client.business.findMany({
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        where: { tenantId },
        include: {
          locations: true,
          integrations: true,
          _count: {
            select: {
              agents: true,
              tasks: true,
              locations: true,
              reviews: true,
            },
          },
        },
      }),
      this.prisma.client.business.count({ where: { tenantId } }),
    ]);

    return ApiResponseBuilder.paginated(maskBusinessRows(businesses), page, limit, total);
  }

  async getBusinessById(tenantId: string, businessId: string) {
    const business = await this.prisma.client.business.findFirst({
      where: { id: businessId, tenantId },
      include: {
        locations: true,
        integrations: true,
        agents: { where: { isActive: true } },
        _count: {
          select: {
            agents: true,
            tasks: true,
            locations: true,
            reviews: true,
          },
        },
      },
    });

    if (!business) {
      throw new NotFoundException('Business not found');
    }

    return ApiResponseBuilder.success(maskBusinessRows(business));
  }

  async createBusiness(tenantId: string, createBusinessDto: CreateBusinessDto) {
    const slug = this.generateSlug(createBusinessDto.name);

    const existing = await this.prisma.client.business.findFirst({
      where: { tenantId, slug },
    });

    if (existing) {
      throw new BadRequestException('Business with similar name already exists');
    }

    // Plan entitlement: enforce the tenant's maxBusinesses limit. Deny when the
    // limit is present and the count would exceed it; a missing/zero limit means
    // "unlimited" (legacy tenants), so we never break tenants that have none set.
    const tenant = await this.prisma.client.tenant.findUnique({ where: { id: tenantId } });
    const maxBusinesses = Number(
      (tenant?.limits as Record<string, unknown> | null)?.maxBusinesses ?? 0,
    );
    if (maxBusinesses > 0) {
      const count = await this.prisma.client.business.count({ where: { tenantId } });
      if (count >= maxBusinesses) {
        throw new BadRequestException(
          `Business limit reached for your plan (${maxBusinesses}). Upgrade your plan to add more businesses.`,
        );
      }
    }

    const business = await this.prisma.client.business.create({
      data: {
        tenantId,
        name: createBusinessDto.name,
        slug,
        description: createBusinessDto.description,
        industry: createBusinessDto.industry,
        category: createBusinessDto.category,
        phone: createBusinessDto.phone,
        email: createBusinessDto.email,
        website: createBusinessDto.website,
        address: createBusinessDto.address,
        city: createBusinessDto.city,
        state: createBusinessDto.state,
        country: createBusinessDto.country,
        postalCode: createBusinessDto.postalCode,
        latitude: createBusinessDto.latitude,
        longitude: createBusinessDto.longitude,
        timezone: createBusinessDto.timezone || 'UTC',
        currency: createBusinessDto.currency || 'USD',
        services: createBusinessDto.services || [],
        status: 'PENDING',
      },
    });

    return ApiResponseBuilder.success(business, 'Business created successfully');
  }

  async updateBusiness(tenantId: string, businessId: string, updateBusinessDto: UpdateBusinessDto) {
    await this.ensureBusinessExists(tenantId, businessId);

    const business = await this.prisma.client.business.update({
      where: { id: businessId },
      data: {
        ...(updateBusinessDto.name && { name: updateBusinessDto.name }),
        ...(updateBusinessDto.description !== undefined && { description: updateBusinessDto.description }),
        ...(updateBusinessDto.industry && { industry: updateBusinessDto.industry }),
        ...(updateBusinessDto.category && { category: updateBusinessDto.category }),
        ...(updateBusinessDto.phone !== undefined && { phone: updateBusinessDto.phone }),
        ...(updateBusinessDto.email !== undefined && { email: updateBusinessDto.email }),
        ...(updateBusinessDto.website !== undefined && { website: updateBusinessDto.website }),
        ...(updateBusinessDto.address !== undefined && { address: updateBusinessDto.address }),
        ...(updateBusinessDto.city !== undefined && { city: updateBusinessDto.city }),
        ...(updateBusinessDto.state !== undefined && { state: updateBusinessDto.state }),
        ...(updateBusinessDto.country !== undefined && { country: updateBusinessDto.country }),
        ...(updateBusinessDto.postalCode !== undefined && { postalCode: updateBusinessDto.postalCode }),
        ...(updateBusinessDto.latitude !== undefined && { latitude: updateBusinessDto.latitude }),
        ...(updateBusinessDto.longitude !== undefined && { longitude: updateBusinessDto.longitude }),
        ...(updateBusinessDto.timezone && { timezone: updateBusinessDto.timezone }),
        ...(updateBusinessDto.currency && { currency: updateBusinessDto.currency }),
        ...(updateBusinessDto.services !== undefined && { services: updateBusinessDto.services }),
        ...(updateBusinessDto.status && { status: updateBusinessDto.status }),
      },
    });

    return ApiResponseBuilder.success(business, 'Business updated successfully');
  }

  async deleteBusiness(tenantId: string, businessId: string) {
    await this.ensureBusinessExists(tenantId, businessId);

    await this.prisma.client.business.delete({
      where: { id: businessId },
    });

    return ApiResponseBuilder.success(null, 'Business deleted successfully');
  }

  async updateBusinessStatus(tenantId: string, businessId: string, status: string) {
    await this.ensureBusinessExists(tenantId, businessId);

    const business = await this.prisma.client.business.update({
      where: { id: businessId },
      data: { status },
    });

    return ApiResponseBuilder.success(business, 'Business status updated successfully');
  }

  async getBusinessStats(tenantId: string, businessId: string) {
    await this.ensureBusinessExists(tenantId, businessId);

    const [agentCount, taskCount, reviewCount, locationCount] = await Promise.all([
      this.prisma.client.agent.count({ where: { tenantId, businessId } }),
      this.prisma.client.task.count({ where: { tenantId, businessId } }),
      this.prisma.client.review.count({ where: { tenantId, businessId } }),
      this.prisma.client.location.count({ where: { businessId } }),
    ]);

    return ApiResponseBuilder.success({
      agentCount,
      taskCount,
      reviewCount,
      locationCount,
    });
  }

  private async ensureBusinessExists(tenantId: string, businessId: string) {
    const business = await this.prisma.client.business.findFirst({
      where: { id: businessId, tenantId },
    });

    if (!business) {
      throw new NotFoundException('Business not found');
    }

    return business;
  }

  private generateSlug(name: string): string {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }
}

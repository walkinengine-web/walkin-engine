import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { CreateLocationDto, UpdateLocationDto } from './dto/create-location.dto';
import { ApiResponseBuilder } from '../common/utils/api-response';

@Injectable()
export class LocationsService {
  constructor(private readonly prisma: PrismaService) {}

  async getLocations(tenantId: string, businessId?: string, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const where: any = { business: { tenantId } };
    if (businessId) {
      where.businessId = businessId;
    }

    const [locations, total] = await Promise.all([
      this.prisma.client.location.findMany({
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        where,
        include: {
          business: { select: { id: true, name: true, slug: true } },
        },
      }),
      this.prisma.client.location.count({ where }),
    ]);

    return ApiResponseBuilder.paginated(locations, page, limit, total);
  }

  async getLocationById(tenantId: string, locationId: string) {
    const location = await this.prisma.client.location.findFirst({
      where: { id: locationId, business: { tenantId } },
      include: {
        business: { select: { id: true, name: true, slug: true } },
        reviews: { take: 5, orderBy: { createdAt: 'desc' } },
        posts: { take: 5, orderBy: { createdAt: 'desc' } },
      },
    });

    if (!location) {
      throw new NotFoundException('Location not found');
    }

    return ApiResponseBuilder.success(location);
  }

  async createLocation(tenantId: string, businessId: string, createLocationDto: CreateLocationDto) {
    const business = await this.prisma.client.business.findFirst({
      where: { id: businessId, tenantId },
    });

    if (!business) {
      throw new NotFoundException('Business not found');
    }

    const location = await this.prisma.client.location.create({
      data: {
        businessId,
        name: createLocationDto.name,
        address: createLocationDto.address,
        city: createLocationDto.city,
        state: createLocationDto.state,
        country: createLocationDto.country,
        postalCode: createLocationDto.postalCode,
        latitude: createLocationDto.latitude,
        longitude: createLocationDto.longitude,
        phone: createLocationDto.phone,
        email: createLocationDto.email,
        timezone: createLocationDto.timezone || 'UTC',
        isPrimary: createLocationDto.isPrimary || false,
      },
      include: {
        business: { select: { id: true, name: true, slug: true } },
      },
    });

    return ApiResponseBuilder.success(location, 'Location created successfully');
  }

  async updateLocation(tenantId: string, locationId: string, updateLocationDto: UpdateLocationDto) {
    await this.ensureLocationExists(tenantId, locationId);

    const location = await this.prisma.client.location.update({
      where: { id: locationId },
      data: {
        ...(updateLocationDto.name && { name: updateLocationDto.name }),
        ...(updateLocationDto.address !== undefined && { address: updateLocationDto.address }),
        ...(updateLocationDto.city !== undefined && { city: updateLocationDto.city }),
        ...(updateLocationDto.state !== undefined && { state: updateLocationDto.state }),
        ...(updateLocationDto.country !== undefined && { country: updateLocationDto.country }),
        ...(updateLocationDto.postalCode !== undefined && { postalCode: updateLocationDto.postalCode }),
        ...(updateLocationDto.latitude !== undefined && { latitude: updateLocationDto.latitude }),
        ...(updateLocationDto.longitude !== undefined && { longitude: updateLocationDto.longitude }),
        ...(updateLocationDto.phone !== undefined && { phone: updateLocationDto.phone }),
        ...(updateLocationDto.email !== undefined && { email: updateLocationDto.email }),
        ...(updateLocationDto.timezone && { timezone: updateLocationDto.timezone }),
        ...(updateLocationDto.isPrimary !== undefined && { isPrimary: updateLocationDto.isPrimary }),
      },
      include: {
        business: { select: { id: true, name: true, slug: true } },
      },
    });

    return ApiResponseBuilder.success(location, 'Location updated successfully');
  }

  async deleteLocation(tenantId: string, locationId: string) {
    await this.ensureLocationExists(tenantId, locationId);

    await this.prisma.client.location.delete({
      where: { id: locationId },
    });

    return ApiResponseBuilder.success(null, 'Location deleted successfully');
  }

  private async ensureLocationExists(tenantId: string, locationId: string) {
    const location = await this.prisma.client.location.findFirst({
      where: { id: locationId, business: { tenantId } },
    });

    if (!location) {
      throw new NotFoundException('Location not found');
    }

    return location;
  }
}

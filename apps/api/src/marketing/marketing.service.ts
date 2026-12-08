import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { ApiResponseBuilder } from '../common/utils/api-response';

@Injectable()
export class MarketingService {
  constructor(private readonly prisma: PrismaService) {}

  async getPosts(tenantId: string, businessId?: string, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const where: any = { tenantId };
    if (businessId) where.businessId = businessId;

    const [posts, total] = await Promise.all([
      this.prisma.client.post.findMany({
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        where,
        include: {
          business: { select: { id: true, name: true } },
          location: { select: { id: true, name: true } },
        },
      }),
      this.prisma.client.post.count({ where }),
    ]);

    return ApiResponseBuilder.paginated(posts, page, limit, total);
  }

  async createPost(tenantId: string, businessId: string, data: any) {
    const post = await this.prisma.client.post.create({
      data: {
        tenantId,
        businessId,
        locationId: data.locationId,
        platform: data.platform || 'GBP',
        title: data.title,
        content: data.content,
        contentType: data.contentType || 'UPDATE',
        mediaUrls: data.mediaUrls || [],
        topic: data.topic,
        status: data.status || 'DRAFT',
        scheduledAt: data.scheduledAt ? new Date(data.scheduledAt) : undefined,
      },
    });

    return ApiResponseBuilder.success(post, 'Post created successfully');
  }

  async publishPost(tenantId: string, postId: string) {
    const post = await this.prisma.client.post.findFirst({
      where: { id: postId, tenantId },
    });

    if (!post) {
      throw new NotFoundException('Post not found');
    }

    const updated = await this.prisma.client.post.update({
      where: { id: postId },
      data: {
        status: 'PUBLISHED',
        publishedAt: new Date(),
      },
    });

    return ApiResponseBuilder.success(updated, 'Post published successfully');
  }

  /** Tenant-scoped post lookup for the publish decision (null when not found). */
  async getPostForPublish(tenantId: string, postId: string) {
    return this.prisma.client.post.findFirst({ where: { id: postId, tenantId } });
  }

  async getMarketingOverview(tenantId: string, businessId: string) {
    const business = await this.prisma.client.business.findFirst({
      where: { id: businessId, tenantId },
    });

    if (!business) {
      throw new NotFoundException('Business not found');
    }

    const [
      totalPosts,
      publishedPosts,
      draftPosts,
      scheduledPosts,
    ] = await Promise.all([
      this.prisma.client.post.count({ where: { tenantId, businessId } }),
      this.prisma.client.post.count({ where: { tenantId, businessId, status: 'PUBLISHED' } }),
      this.prisma.client.post.count({ where: { tenantId, businessId, status: 'DRAFT' } }),
      this.prisma.client.post.count({ where: { tenantId, businessId, status: 'SCHEDULED' } }),
    ]);

    return ApiResponseBuilder.success({
      totalPosts,
      publishedPosts,
      draftPosts,
      scheduledPosts,
    });
  }

  async getCrmLeads(tenantId: string, businessId?: string, status?: string, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const where: any = { tenantId };
    if (businessId) where.businessId = businessId;
    if (status) where.status = status;

    const [leads, total] = await Promise.all([
      this.prisma.client.crmLead.findMany({
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        where,
      }),
      this.prisma.client.crmLead.count({ where }),
    ]);

    return ApiResponseBuilder.paginated(leads, page, limit, total);
  }

  async createCrmLead(tenantId: string, businessId: string, data: any) {
    const lead = await this.prisma.client.crmLead.create({
      data: {
        tenantId,
        businessId,
        name: data.name,
        email: data.email,
        phone: data.phone,
        source: data.source || 'MANUAL',
        status: data.status || 'NEW',
        notes: data.notes,
        tags: data.tags || [],
        customFields: data.customFields || {},
      },
    });

    return ApiResponseBuilder.success(lead, 'CRM lead created successfully');
  }

  async updateCrmLead(tenantId: string, leadId: string, data: any) {
    const lead = await this.prisma.client.crmLead.findFirst({
      where: { id: leadId, tenantId },
    });
    if (!lead) throw new NotFoundException('Lead not found');

    const updated = await this.prisma.client.crmLead.update({
      where: { id: leadId },
      data: {
        status: data.status ?? lead.status,
        notes: data.notes !== undefined ? data.notes : lead.notes,
        tags: data.tags ?? (Array.isArray(lead.tags) ? lead.tags : []),
      },
    });

    return ApiResponseBuilder.success(updated, 'CRM lead updated successfully');
  }
}

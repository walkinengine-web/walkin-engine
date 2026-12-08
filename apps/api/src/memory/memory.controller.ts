import { Body, Controller, Delete, Get, Param, Post, Put, Query, Req, UseGuards, BadRequestException } from '@nestjs/common';
import { ApiOperation, ApiTags, ApiParam, ApiQuery, ApiBody, ApiResponse } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@walkin/shared';
import { BusinessMemoryService } from './business-memory.service';
import { PrismaService } from '../database/prisma.service';

/**
 * GET /memory/:businessId                        — all facts
 * POST /memory/:businessId                       — record a fact
 * GET /memory/:businessId/category/:category     — facts by category
 * GET /memory/:businessId/key/:category/:key     — single fact
 * PUT  /memory/:businessId/key/:category/:key    — update a fact
 * DELETE /memory/:businessId/key/:category/:key  — delete a fact
 */
@ApiTags('Memory')
@Controller('memory')
@UseGuards(JwtAuthGuard, RolesGuard)
export class MemoryController {
  constructor(
    private readonly memory: BusinessMemoryService,
    private readonly prisma: PrismaService,
  ) {}

  private async biz(req: any, businessId?: string) {
    const id = businessId || req.businessId;
    if (!id) return null;
    return this.prisma.client.business.findFirst({ where: { id, tenantId: req.tenantId } });
  }

  @Get(':businessId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Get all business memory facts' })
  @ApiParam({ name: 'businessId' })
  @ApiQuery({ name: 'category', required: false })
  @ApiResponse({ status: 200, description: 'Memory facts list' })
  async getAll(@Req() req: any, @Param('businessId') businessId: string, @Query('category') category?: string) {
    const business = await this.biz(req, businessId);
    if (!business) throw new BadRequestException('Invalid business ID');
    const cats = category ? [category] : undefined;
    const facts = await this.memory.getAll(req.tenantId, businessId, cats);
    return { businessId, count: facts.length, facts };
  }

  @Post(':businessId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Record a business memory fact' })
  @ApiParam({ name: 'businessId' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['category', 'key', 'value'],
      properties: {
        category: { type: 'string' },
        key: { type: 'string' },
        value: {},
        source: { type: 'string', enum: ['VERIFIED_API', 'CUSTOMER_PROVIDED', 'ESTIMATED', 'AI_DERIVED'] },
        confidence: { type: 'number' },
        ttlDays: { type: 'number' },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Fact recorded' })
  async record(@Req() req: any, @Param('businessId') businessId: string, @Body() body: Record<string, unknown>) {
    const business = await this.biz(req, businessId);
    if (!business) throw new BadRequestException('Invalid business ID');
    const { category, key, value, source, confidence, ttlDays } = body;
    if (!category || !key || value === undefined) {
      throw new BadRequestException('category, key, and value are required');
    }
    await this.memory.record({
      tenantId: req.tenantId,
      businessId,
      category: String(category),
      key: String(key),
      value: value as any,
      source: source as any,
      confidence: typeof confidence === 'number' ? confidence : undefined,
      ttlDays: typeof ttlDays === 'number' ? ttlDays : undefined,
    });
    return { businessId, category, key, recorded: true };
  }

  @Get(':businessId/category/:category')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Get memory facts by category' })
  @ApiParam({ name: 'businessId' })
  @ApiParam({ name: 'category' })
  @ApiResponse({ status: 200, description: 'Facts for the category' })
  async byCategory(@Req() req: any, @Param('businessId') businessId: string, @Param('category') category: string) {
    const business = await this.biz(req, businessId);
    if (!business) throw new BadRequestException('Invalid business ID');
    const facts = await this.memory.getAll(req.tenantId, businessId, [category]);
    return { businessId, category, count: facts.length, facts };
  }

  @Get(':businessId/key/:category/:key')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Get a single memory fact by category and key' })
  @ApiParam({ name: 'businessId' })
  @ApiParam({ name: 'category' })
  @ApiParam({ name: 'key' })
  @ApiResponse({ status: 200, description: 'The fact (or null)' })
  async get(@Req() req: any, @Param('businessId') businessId: string, @Param('category') category: string, @Param('key') key: string) {
    const business = await this.biz(req, businessId);
    if (!business) throw new BadRequestException('Invalid business ID');
    const fact = await this.memory.get(req.tenantId, businessId, category, key);
    return { businessId, category, key, fact };
  }

  @Put(':businessId/key/:category/:key')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Update a memory fact (confidence, value, or TTL)' })
  @ApiParam({ name: 'businessId' })
  @ApiParam({ name: 'category' })
  @ApiParam({ name: 'key' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        value: {},
        confidence: { type: 'number' },
        ttlDays: { type: 'number' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Updated fact' })
  async update(
    @Req() req: any,
    @Param('businessId') businessId: string,
    @Param('category') category: string,
    @Param('key') key: string,
    @Body() body: Record<string, unknown>,
  ) {
    const business = await this.biz(req, businessId);
    if (!business) throw new BadRequestException('Invalid business ID');
    const patch: { value?: unknown; confidence?: number; ttlDays?: number } = {};
    if (body.value !== undefined) patch.value = body.value;
    if (typeof body.confidence === 'number') patch.confidence = body.confidence;
    if (typeof body.ttlDays === 'number') patch.ttlDays = body.ttlDays;
    const fact = await this.memory.update(req.tenantId, businessId, category, key, patch);
    return { businessId, category, key, fact };
  }

  @Delete(':businessId/key/:category/:key')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Delete a memory fact' })
  @ApiParam({ name: 'businessId' })
  @ApiParam({ name: 'category' })
  @ApiParam({ name: 'key' })
  @ApiResponse({ status: 200, description: 'Deletion confirmed' })
  async delete(@Req() req: any, @Param('businessId') businessId: string, @Param('category') category: string, @Param('key') key: string) {
    const business = await this.biz(req, businessId);
    if (!business) throw new BadRequestException('Invalid business ID');
    const removed = await this.memory.delete(req.tenantId, businessId, category, key);
    return { businessId, category, key, deleted: removed };
  }
}

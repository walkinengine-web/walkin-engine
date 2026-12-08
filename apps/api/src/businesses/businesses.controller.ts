import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiQuery, ApiParam } from '@nestjs/swagger';
import { BusinessesService } from './businesses.service';
import { CreateBusinessDto, UpdateBusinessDto } from './dto/create-business.dto';
import { UpdateBusinessStatusDto } from './dto/update-business-status.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@walkin/shared';

@ApiTags('Businesses')
@Controller('businesses')
@UseGuards(JwtAuthGuard, RolesGuard)
export class BusinessesController {
  constructor(private readonly businessesService: BusinessesService) {}

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Get all businesses' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiResponse({ status: 200, description: 'Businesses retrieved successfully' })
  getBusinesses(@Request() req: any, @Query('page') page?: string, @Query('limit') limit?: string) {
    const tenantId = req.tenantId;
    return this.businessesService.getBusinesses(tenantId, page ? parseInt(page) : 1, limit ? parseInt(limit) : 20);
  }

  @Get(':businessId')
  @ApiOperation({ summary: 'Get business by ID' })
  @ApiParam({ name: 'businessId', description: 'Business ID' })
  @ApiResponse({ status: 200, description: 'Business retrieved successfully' })
  @ApiResponse({ status: 404, description: 'Business not found' })
  getBusinessById(@Request() req: any, @Param('businessId') businessId: string) {
    return this.businessesService.getBusinessById(req.tenantId, businessId);
  }

  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Create a new business' })
  @ApiResponse({ status: 201, description: 'Business created successfully' })
  createBusiness(@Request() req: any, @Body() createBusinessDto: CreateBusinessDto) {
    return this.businessesService.createBusiness(req.tenantId, createBusinessDto);
  }

  @Put(':businessId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Update business' })
  @ApiParam({ name: 'businessId', description: 'Business ID' })
  @ApiResponse({ status: 200, description: 'Business updated successfully' })
  updateBusiness(@Request() req: any, @Param('businessId') businessId: string, @Body() updateBusinessDto: UpdateBusinessDto) {
    return this.businessesService.updateBusiness(req.tenantId, businessId, updateBusinessDto);
  }

  @Delete(':businessId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Delete business' })
  @ApiParam({ name: 'businessId', description: 'Business ID' })
  @ApiResponse({ status: 200, description: 'Business deleted successfully' })
  deleteBusiness(@Request() req: any, @Param('businessId') businessId: string) {
    return this.businessesService.deleteBusiness(req.tenantId, businessId);
  }

  @Put(':businessId/status')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Update business status' })
  @ApiParam({ name: 'businessId', description: 'Business ID' })
  @ApiResponse({ status: 200, description: 'Business status updated successfully' })
  updateBusinessStatus(@Request() req: any, @Param('businessId') businessId: string, @Body() updateStatusDto: UpdateBusinessStatusDto) {
    return this.businessesService.updateBusinessStatus(req.tenantId, businessId, updateStatusDto.status);
  }

  @Get(':businessId/stats')
  @ApiOperation({ summary: 'Get business statistics' })
  @ApiParam({ name: 'businessId', description: 'Business ID' })
  @ApiResponse({ status: 200, description: 'Business stats retrieved successfully' })
  getBusinessStats(@Request() req: any, @Param('businessId') businessId: string) {
    return this.businessesService.getBusinessStats(req.tenantId, businessId);
  }
}

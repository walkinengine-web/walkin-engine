import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseGuards, Request, BadRequestException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiQuery, ApiParam, ApiBody } from '@nestjs/swagger';
import { LocationsService } from './locations.service';
import { CreateLocationDto, UpdateLocationDto } from './dto/create-location.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@walkin/shared';

@ApiTags('Locations')
@Controller('locations')
@UseGuards(JwtAuthGuard, RolesGuard)
export class LocationsController {
  constructor(private readonly locationsService: LocationsService) {}

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Get all locations' })
  @ApiQuery({ name: 'businessId', required: false })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiResponse({ status: 200, description: 'Locations retrieved successfully' })
  getLocations(@Request() req: any, @Query('businessId') businessId?: string, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.locationsService.getLocations(req.tenantId, businessId, page ? parseInt(page) : 1, limit ? parseInt(limit) : 20);
  }

  @Get(':locationId')
  @ApiOperation({ summary: 'Get location by ID' })
  @ApiParam({ name: 'locationId', description: 'Location ID' })
  @ApiResponse({ status: 200, description: 'Location retrieved successfully' })
  @ApiResponse({ status: 404, description: 'Location not found' })
  getLocationById(@Request() req: any, @Param('locationId') locationId: string) {
    return this.locationsService.getLocationById(req.tenantId, locationId);
  }

  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Create a new location' })
  @ApiBody({ type: CreateLocationDto })
  @ApiResponse({ status: 201, description: 'Location created successfully' })
  createLocation(@Request() req: any, @Body() createLocationDto: CreateLocationDto) {
    const businessId = req.business?.id;
    if (!businessId) {
      throw new BadRequestException('Business ID is required');
    }
    return this.locationsService.createLocation(req.tenantId, businessId, createLocationDto);
  }

  @Put(':locationId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Update location' })
  @ApiParam({ name: 'locationId', description: 'Location ID' })
  @ApiResponse({ status: 200, description: 'Location updated successfully' })
  updateLocation(@Request() req: any, @Param('locationId') locationId: string, @Body() updateLocationDto: UpdateLocationDto) {
    return this.locationsService.updateLocation(req.tenantId, locationId, updateLocationDto);
  }

  @Delete(':locationId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Delete location' })
  @ApiParam({ name: 'locationId', description: 'Location ID' })
  @ApiResponse({ status: 200, description: 'Location deleted successfully' })
  deleteLocation(@Request() req: any, @Param('locationId') locationId: string) {
    return this.locationsService.deleteLocation(req.tenantId, locationId);
  }
}

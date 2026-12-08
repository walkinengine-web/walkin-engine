import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiParam, ApiQuery } from '@nestjs/swagger';
import { IntegrationsService } from './integrations.service';
import { GoogleBusinessLiveService } from './google-business-live.service';
import { ConnectIntegrationDto, UpdateIntegrationDto } from './dto/connect-integration.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@walkin/shared';

@ApiTags('Integrations')
@Controller('integrations')
@UseGuards(JwtAuthGuard, RolesGuard)
export class IntegrationsController {
  constructor(
    private readonly integrationsService: IntegrationsService,
    private readonly googleBusinessLive: GoogleBusinessLiveService,
  ) {}

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Get all integrations' })
  @ApiResponse({ status: 200, description: 'Integrations retrieved successfully' })
  getIntegrations(@Request() req: any) {
    return this.integrationsService.getIntegrations(req.tenantId, req.business?.id);
  }

  @Get('google-business/live')
  @ApiOperation({ summary: 'Fetch live Google Business Profile data for the dashboard' })
  @ApiQuery({ name: 'businessId', required: false, description: 'Scope to a specific business' })
  @ApiResponse({ status: 200, description: 'Live GBP business info, performance metrics, and locations' })
  getGoogleBusinessLive(@Request() req: any, @Query('businessId') businessId?: string) {
    return this.googleBusinessLive.getLiveData(req.tenantId, businessId || req.business?.id);
  }

  @Get('google-business/locations')
  @ApiOperation({ summary: 'List authorized Google accounts + locations for selection (onboarding)' })
  @ApiQuery({ name: 'businessId', required: false, description: 'Scope to a specific business' })
  @ApiResponse({ status: 200, description: 'Accounts + locations, or an honest NOT-connected reason' })
  listGoogleBusinessLocations(@Request() req: any, @Query('businessId') businessId?: string) {
    return this.googleBusinessLive.listLocations(req.tenantId, businessId || req.business?.id);
  }

  @Post('google-business/select-location')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Bind a selected Google location to the business and enable GBP sync' })
  @ApiResponse({ status: 200, description: 'Location bound and GBP sync enabled' })
  selectGoogleBusinessLocation(@Request() req: any, @Body() body: { locationId: string; accountId?: string; businessId?: string }) {
    const biz = body.businessId || req.business?.id;
    if (!biz || !body.locationId) {
      return { error: 'businessId and locationId are required' };
    }
    return this.googleBusinessLive.selectLocation(req.tenantId, biz, body.locationId, body.accountId);
  }

  @Get('status')
  @ApiOperation({ summary: 'Get integration provider statuses' })
  @ApiResponse({ status: 200, description: 'Provider statuses retrieved successfully' })
  getProviderStatus(@Request() req: any) {
    return this.integrationsService.getProviderStatus(req.tenantId);
  }

  @Get(':integrationId')
  @ApiOperation({ summary: 'Get integration by ID' })
  @ApiParam({ name: 'integrationId', description: 'Integration ID' })
  @ApiResponse({ status: 200, description: 'Integration retrieved successfully' })
  getIntegrationById(@Request() req: any, @Param('integrationId') integrationId: string) {
    return this.integrationsService.getIntegrationById(req.tenantId, integrationId);
  }

  @Post('connect')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Connect an integration' })
  @ApiResponse({ status: 201, description: 'Integration connected successfully' })
  connectIntegration(@Request() req: any, @Body() connectIntegrationDto: ConnectIntegrationDto) {
    return this.integrationsService.connectIntegration(req.tenantId, req.business?.id, connectIntegrationDto);
  }

  @Post(':integrationId/disconnect')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Disconnect an integration' })
  @ApiParam({ name: 'integrationId', description: 'Integration ID' })
  @ApiResponse({ status: 200, description: 'Integration disconnected successfully' })
  disconnectIntegration(@Request() req: any, @Param('integrationId') integrationId: string) {
    return this.integrationsService.disconnectIntegration(req.tenantId, integrationId);
  }

  @Put(':integrationId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Update integration' })
  @ApiParam({ name: 'integrationId', description: 'Integration ID' })
  @ApiResponse({ status: 200, description: 'Integration updated successfully' })
  updateIntegration(@Request() req: any, @Param('integrationId') integrationId: string, @Body() updateIntegrationDto: UpdateIntegrationDto) {
    return this.integrationsService.updateIntegration(req.tenantId, integrationId, updateIntegrationDto);
  }

  @Delete(':integrationId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Delete integration' })
  @ApiParam({ name: 'integrationId', description: 'Integration ID' })
  @ApiResponse({ status: 200, description: 'Integration deleted successfully' })
  deleteIntegration(@Request() req: any, @Param('integrationId') integrationId: string) {
    return this.integrationsService.deleteIntegration(req.tenantId, integrationId);
  }
}

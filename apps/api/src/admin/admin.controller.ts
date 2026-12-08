import { Controller, Get, Put, Body, Param, Query, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiQuery, ApiParam } from '@nestjs/swagger';
import { AdminService } from './admin.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@walkin/shared';

@ApiTags('Admin')
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('dashboard')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Get admin dashboard statistics' })
  @ApiResponse({ status: 200, description: 'Dashboard stats retrieved successfully' })
  getDashboardStats(@Request() _req: any) {
    return this.adminService.getDashboardStats();
  }

  @Get('clients')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'SaaS view: every client business + the real autonomous work done for it (ranks, profile, health, recommendations, leads, agent tasks)' })
  @ApiResponse({ status: 200, description: 'Per-client observed data + platform totals' })
  getSaaSOverview() {
    return this.adminService.getSaaSOverview();
  }

  @Get('tenants')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Get all tenants (admin)' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiResponse({ status: 200, description: 'Tenants retrieved successfully' })
  getAllTenants(@Query('page') page?: string, @Query('limit') limit?: string) {
    return this.adminService.getAllTenants(page ? parseInt(page) : 1, limit ? parseInt(limit) : 20);
  }

  @Get('users')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Get all users (admin)' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiResponse({ status: 200, description: 'Users retrieved successfully' })
  getAllUsers(@Query('page') page?: string, @Query('limit') limit?: string) {
    return this.adminService.getAllUsers(page ? parseInt(page) : 1, limit ? parseInt(limit) : 20);
  }

  @Put('users/:userId/role')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Update user role' })
  @ApiParam({ name: 'userId', description: 'User ID' })
  @ApiResponse({ status: 200, description: 'User role updated successfully' })
  updateUserRole(@Param('userId') userId: string, @Body('role') role: string) {
    return this.adminService.updateUserRole(userId, role);
  }

  @Put('users/:userId/suspend')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Suspend a user' })
  @ApiParam({ name: 'userId', description: 'User ID' })
  @ApiResponse({ status: 200, description: 'User suspended successfully' })
  suspendUser(@Param('userId') userId: string) {
    return this.adminService.suspendUser(userId);
  }

  @Get('audit-logs')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Get audit logs' })
  @ApiQuery({ name: 'tenantId', required: false })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiResponse({ status: 200, description: 'Audit logs retrieved successfully' })
  getAuditLogs(@Query('tenantId') tenantId?: string, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.adminService.getAuditLogs(tenantId, page ? parseInt(page) : 1, limit ? parseInt(limit) : 20);
  }
}

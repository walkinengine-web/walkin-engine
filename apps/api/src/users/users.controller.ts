import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiQuery, ApiParam } from '@nestjs/swagger';
import { UsersService } from './users.service';
import { CreateUserDto, UpdateUserDto, InviteUserDto } from './dto/create-user.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@walkin/shared';
import { TenantId } from '../common/decorators/tenant.decorator';

@ApiTags('Users')
@Controller('users')
@UseGuards(JwtAuthGuard, RolesGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Get all users' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'tenantId', required: false })
  @ApiResponse({ status: 200, description: 'Users retrieved successfully' })
  getUsers(@Query('page') page?: string, @Query('limit') limit?: string, @Query('tenantId') tenantId?: string) {
    return this.usersService.getUsers(
      page ? parseInt(page) : 1,
      limit ? parseInt(limit) : 20,
      tenantId,
    );
  }

  @Get('me')
  @ApiOperation({ summary: 'Get current user' })
  @ApiResponse({ status: 200, description: 'Current user retrieved successfully' })
  getCurrentUser(@Request() req: any) {
    return this.usersService.getCurrentUser(req.user?.userId || req.user?.sub);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get user by ID' })
  @ApiParam({ name: 'id', description: 'User ID' })
  @ApiResponse({ status: 200, description: 'User retrieved successfully' })
  @ApiResponse({ status: 404, description: 'User not found' })
  getUserById(@Param('id') id: string) {
    return this.usersService.getUserById(id);
  }

  @Put(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Update user' })
  @ApiParam({ name: 'id', description: 'User ID' })
  @ApiResponse({ status: 200, description: 'User updated successfully' })
  updateUser(@Param('id') id: string, @Body() updateUserDto: UpdateUserDto) {
    return this.usersService.updateUser(id, updateUserDto);
  }

  @Put(':id/status')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Update user status' })
  @ApiParam({ name: 'id', description: 'User ID' })
  @ApiResponse({ status: 200, description: 'User status updated successfully' })
  updateUserStatus(@Param('id') id: string, @Body('status') status: string) {
    return this.usersService.updateUserStatus(id, status);
  }

  @Post('invite')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Invite a user to tenant' })
  @ApiResponse({ status: 200, description: 'User invited successfully' })
  inviteUser(@Request() req: any, @Body() inviteUserDto: InviteUserDto) {
    const tenantId = req.tenantId;
    return this.usersService.inviteUser(tenantId, inviteUserDto);
  }

  @Get('tenants/me')
  @ApiOperation({ summary: 'Get current user tenants' })
  @ApiResponse({ status: 200, description: 'User tenants retrieved successfully' })
  getUserTenants(@Request() req: any) {
    return this.usersService.getUserTenants(req.user?.userId || req.user?.sub);
  }

  // Self-service data erasure (privacy): any authenticated member can delete
  // their own account. Declared BEFORE the parametric :id route and targeting
  // the JWT user only, so it can never delete another user.
  @Delete('me')
  @ApiOperation({ summary: 'Self-service: delete my account' })
  @ApiResponse({ status: 200, description: 'Own account deleted' })
  deleteOwnUser(@Request() req: any) {
    const userId = req.user?.userId || req.user?.sub;
    return this.usersService.deleteUser(userId, undefined);
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Delete user' })
  @ApiParam({ name: 'id', description: 'User ID' })
  @ApiResponse({ status: 200, description: 'User deleted successfully' })
  deleteUser(@Request() req: any, @Param('id') id: string) {
    // A TENANT_ADMIN may only delete users of their own tenant; SUPER_ADMIN is
    // global. Prevents cross-tenant user destruction.
    const callerTenantId = req.user?.role === UserRole.SUPER_ADMIN ? undefined : req.tenantId;
    return this.usersService.deleteUser(id, callerTenantId);
  }
}

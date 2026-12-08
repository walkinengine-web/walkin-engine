import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiQuery, ApiParam } from '@nestjs/swagger';
import { AgentsService } from './agents.service';
import { CreateAgentDto, UpdateAgentDto } from './dto/create-agent.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@walkin/shared';

@ApiTags('Agents')
@Controller('agents')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AgentsController {
  constructor(private readonly agentsService: AgentsService) {}

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Get all agents' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiResponse({ status: 200, description: 'Agents retrieved successfully' })
  getAgents(@Request() req: any, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.agentsService.getAgents(req.tenantId, req.business?.id, page ? parseInt(page) : 1, limit ? parseInt(limit) : 20);
  }

  @Get(':agentId')
  @ApiOperation({ summary: 'Get agent by ID' })
  @ApiParam({ name: 'agentId', description: 'Agent ID' })
  @ApiResponse({ status: 200, description: 'Agent retrieved successfully' })
  @ApiResponse({ status: 404, description: 'Agent not found' })
  getAgentById(@Request() req: any, @Param('agentId') agentId: string) {
    return this.agentsService.getAgentById(req.tenantId, agentId);
  }

  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Create a new agent' })
  @ApiResponse({ status: 201, description: 'Agent created successfully' })
  createAgent(@Request() req: any, @Body() createAgentDto: CreateAgentDto) {
    return this.agentsService.createAgent(req.tenantId, createAgentDto);
  }

  @Put(':agentId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Update agent' })
  @ApiParam({ name: 'agentId', description: 'Agent ID' })
  @ApiResponse({ status: 200, description: 'Agent updated successfully' })
  updateAgent(@Request() req: any, @Param('agentId') agentId: string, @Body() updateAgentDto: UpdateAgentDto) {
    return this.agentsService.updateAgent(req.tenantId, agentId, updateAgentDto);
  }

  @Delete(':agentId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Delete agent' })
  @ApiParam({ name: 'agentId', description: 'Agent ID' })
  @ApiResponse({ status: 200, description: 'Agent deleted successfully' })
  deleteAgent(@Request() req: any, @Param('agentId') agentId: string) {
    return this.agentsService.deleteAgent(req.tenantId, agentId);
  }

  @Post(':agentId/activate')
  @ApiOperation({ summary: 'Activate agent' })
  @ApiParam({ name: 'agentId', description: 'Agent ID' })
  @ApiResponse({ status: 200, description: 'Agent activated successfully' })
  activateAgent(@Request() req: any, @Param('agentId') agentId: string) {
    return this.agentsService.activateAgent(req.tenantId, agentId);
  }

  @Post(':agentId/deactivate')
  @ApiOperation({ summary: 'Deactivate agent' })
  @ApiParam({ name: 'agentId', description: 'Agent ID' })
  @ApiResponse({ status: 200, description: 'Agent deactivated successfully' })
  deactivateAgent(@Request() req: any, @Param('agentId') agentId: string) {
    return this.agentsService.deactivateAgent(req.tenantId, agentId);
  }

  @Get(':agentId/stats')
  @ApiOperation({ summary: 'Get agent statistics' })
  @ApiParam({ name: 'agentId', description: 'Agent ID' })
  @ApiResponse({ status: 200, description: 'Agent stats retrieved successfully' })
  getAgentStats(@Request() req: any, @Param('agentId') agentId: string) {
    return this.agentsService.getAgentStats(req.tenantId, agentId);
  }

  @Post('initialize')
  @ApiOperation({ summary: 'Initialize all agents for the current tenant' })
  @ApiResponse({ status: 200, description: 'Agents initialized successfully' })
  initializeAgents(@Request() req: any) {
    return this.agentsService.initializeAgents(req.tenantId, req.business?.id);
  }
}

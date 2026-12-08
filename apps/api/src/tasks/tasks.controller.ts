import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiQuery, ApiParam } from '@nestjs/swagger';
import { TasksService } from './tasks.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@walkin/shared';

@ApiTags('Tasks')
@Controller('tasks')
@UseGuards(JwtAuthGuard, RolesGuard)
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Get all tasks' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'agentId', required: false })
  @ApiQuery({ name: 'businessId', required: false })
  @ApiResponse({ status: 200, description: 'Tasks retrieved successfully' })
  getTasks(@Request() req: any, @Query('page') page?: string, @Query('limit') limit?: string, @Query('agentId') agentId?: string, @Query('businessId') businessId?: string) {
    return this.tasksService.getTasks(req.tenantId, businessId, agentId, page ? parseInt(page) : 1, limit ? parseInt(limit) : 20);
  }

  @Get(':taskId')
  @ApiOperation({ summary: 'Get task by ID' })
  @ApiParam({ name: 'taskId', description: 'Task ID' })
  @ApiResponse({ status: 200, description: 'Task retrieved successfully' })
  @ApiResponse({ status: 404, description: 'Task not found' })
  getTaskById(@Request() req: any, @Param('taskId') taskId: string) {
    return this.tasksService.getTaskById(req.tenantId, taskId);
  }

  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Create a new task' })
  @ApiResponse({ status: 201, description: 'Task created successfully' })
  createTask(@Request() req: any, @Body() createTaskDto: CreateTaskDto) {
    return this.tasksService.createTask(req.tenantId, createTaskDto);
  }

  @Post(':taskId/execute')
  @ApiOperation({ summary: 'Execute a task' })
  @ApiParam({ name: 'taskId', description: 'Task ID' })
  @ApiResponse({ status: 200, description: 'Task execution started' })
  executeTask(@Request() req: any, @Param('taskId') taskId: string) {
    return this.tasksService.executeTask(req.tenantId, taskId);
  }

  @Post(':taskId/retry')
  @ApiOperation({ summary: 'Retry a failed task' })
  @ApiParam({ name: 'taskId', description: 'Task ID' })
  @ApiResponse({ status: 200, description: 'Task retried successfully' })
  retryTask(@Request() req: any, @Param('taskId') taskId: string) {
    return this.tasksService.retryTask(req.tenantId, taskId);
  }

  @Delete(':taskId')
  @ApiOperation({ summary: 'Cancel a task' })
  @ApiParam({ name: 'taskId', description: 'Task ID' })
  @ApiResponse({ status: 200, description: 'Task cancelled successfully' })
  cancelTask(@Request() req: any, @Param('taskId') taskId: string) {
    return this.tasksService.cancelTask(req.tenantId, taskId);
  }

  @Get(':taskId/results')
  @ApiOperation({ summary: 'Get task results and execution history' })
  @ApiParam({ name: 'taskId', description: 'Task ID' })
  @ApiResponse({ status: 200, description: 'Task results retrieved successfully' })
  getTaskResults(@Request() req: any, @Param('taskId') taskId: string) {
    return this.tasksService.getTaskResults(req.tenantId, taskId);
  }

  @Delete('running/cancel-all')
  @ApiOperation({ summary: 'Cancel all running tasks' })
  @ApiResponse({ status: 200, description: 'Running tasks cancelled' })
  cancelRunningTasks(@Request() req: any) {
    return this.tasksService.cancelRunningTasks(req.tenantId);
  }
}

import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  Patch,
  Delete,
  UseGuards,
  UsePipes,
  ValidationPipe,
  HttpCode,
  HttpStatus,
  Request,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { WorkflowsService } from './workflows.service';
import { CreateWorkflowDto } from './dto/create-workflow.dto';
import { UpdateWorkflowDto } from './dto/update-workflow.dto';
import { WorkflowQueryDto } from './dto/workflow-query.dto';
import { WorkflowExecutionQueryDto } from './dto/workflow-execution-query.dto';

@ApiTags('Workflows')
@ApiBearerAuth()
@Controller('workflows')
@UseGuards(JwtAuthGuard, TenantGuard)
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
export class WorkflowsController {
  constructor(private readonly workflowsService: WorkflowsService) {}

  @Post()
  @Permissions('workflows:create')
  @ApiOperation({ summary: 'Create a new workflow' })
  create(@Body() createWorkflowDto: CreateWorkflowDto, @Request() req: any) {
    return this.workflowsService.create(createWorkflowDto, req.tenantId, req.user?.sub);
  }

  @Get()
  @ApiOperation({ summary: 'Get all workflows' })
  findAll(@Query() query: WorkflowQueryDto, @Request() req: any) {
    return this.workflowsService.findAll(req.tenantId, undefined, query.activeOnly);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get workflow by ID' })
  findOne(@Param('id') id: string, @Request() req: any) {
    return this.workflowsService.findOne(id, req.tenantId);
  }

  @Get(':id/stats')
  @ApiOperation({ summary: 'Get workflow execution statistics' })
  getStats(@Param('id') id: string, @Query() query: WorkflowExecutionQueryDto, @Request() req: any) {
    return this.workflowsService.getExecutionStats(id, req.tenantId);
  }

  @Patch(':id')
  @Permissions('workflows:update')
  @ApiOperation({ summary: 'Update workflow' })
  update(@Param('id') id: string, @Body() updateWorkflowDto: UpdateWorkflowDto, @Request() req: any) {
    return this.workflowsService.update(id, updateWorkflowDto, req.tenantId);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permissions('workflows:delete')
  @ApiOperation({ summary: 'Delete workflow' })
  remove(@Param('id') id: string, @Request() req: any) {
    return this.workflowsService.remove(id, req.tenantId);
  }
}

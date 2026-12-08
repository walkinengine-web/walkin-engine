import { IsString, IsNotEmpty, MaxLength, IsOptional, IsObject, IsInt, Min, Max, IsArray } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateTaskDto {
  @ApiProperty({ example: 'agent_123' })
  @IsString()
  @IsNotEmpty()
  agentId: string;

  @ApiProperty({ example: 'business_audit' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  type: string;

  @ApiProperty({ example: 'Audit business profile' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiProperty({ example: 'Perform a full audit', required: false })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiProperty({ type: 'object' })
  @IsObject()
  input: Record<string, any>;

  @ApiProperty({ example: 'MEDIUM', required: false })
  @IsOptional()
  @IsString()
  priority?: string;

  @ApiProperty({ example: 120000, required: false })
  @IsOptional()
  @IsInt()
  @Min(1000)
  @Max(3600000)
  timeoutMs?: number;

  @ApiProperty({ example: 3, required: false })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(5)
  maxRetries?: number;

  @ApiProperty({ example: 10, required: false })
  @IsOptional()
  @IsInt()
  @Min(1)
  executionBudget?: number;

  @ApiProperty({ example: 'task_123', required: false })
  @IsOptional()
  @IsString()
  parentTaskId?: string;

  @ApiProperty({ example: 'business_123', required: false })
  @IsOptional()
  @IsString()
  businessId?: string;

  @ApiProperty({ example: 'department_123', required: false })
  @IsOptional()
  @IsString()
  departmentId?: string;
}

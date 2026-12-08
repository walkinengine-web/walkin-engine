import { IsString, IsNotEmpty, MaxLength, IsOptional, IsBoolean, IsArray, IsObject } from 'class-validator';
import { ApiProperty, PartialType } from '@nestjs/swagger';

export class CreateAgentDto {
  @ApiProperty({ example: 'Business Audit Agent' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiProperty({ example: 'BUSINESS_AUDIT' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  code: string;

  @ApiProperty({ example: 'Performs comprehensive business profile audits', required: false })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiProperty({ example: 'You are a business audit agent...' })
  @IsString()
  @IsNotEmpty()
  systemPrompt: string;

  @ApiProperty({ example: 'Business Analyst' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  role: string;

  @ApiProperty({ example: ['audit', 'analysis'] })
  @IsArray()
  responsibilities: string[];

  @ApiProperty({ example: ['search', 'reporting'] })
  @IsArray()
  skills: string[];

  @ApiProperty({ example: ['web_search', 'scraper'] })
  @IsArray()
  tools: string[];

  @ApiProperty({ type: 'object' })
  @IsObject()
  inputSchema: Record<string, any>;

  @ApiProperty({ type: 'object' })
  @IsObject()
  outputSchema: Record<string, any>;

  @ApiProperty({ example: 'L0_READ', required: false })
  @IsOptional()
  @IsString()
  permissionLevel?: string;

  @ApiProperty({ example: true, required: false })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiProperty({ type: 'object', required: false })
  @IsOptional()
  @IsObject()
  config?: Record<string, any>;

  @ApiProperty({ example: 'business_123', required: false })
  @IsOptional()
  @IsString()
  businessId?: string;

  @ApiProperty({ example: 'dept_123', required: false })
  @IsOptional()
  @IsString()
  departmentId?: string;
}

export class UpdateAgentDto extends PartialType(CreateAgentDto) {
  @ApiProperty({ example: 'RUNNING', required: false })
  @IsOptional()
  @IsString()
  status?: string;
}

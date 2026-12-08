import { IsOptional, IsString, IsObject, IsNumber, Min, Max } from 'class-validator';

export class ExecuteAgentDto {
  @IsOptional()
  @IsString()
  type?: string;

  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsObject()
  input?: Record<string, any>;

  @IsOptional()
  @IsString()
  priority?: string;

  @IsOptional()
  @IsNumber()
  @Min(1000)
  timeoutMs?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  maxRetries?: number;

  @IsOptional()
  @IsNumber()
  executionBudget?: number;
}

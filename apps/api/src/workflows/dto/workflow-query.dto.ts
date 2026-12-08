import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsBoolean } from 'class-validator';

export class WorkflowQueryDto {
  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  activeOnly?: boolean;
}

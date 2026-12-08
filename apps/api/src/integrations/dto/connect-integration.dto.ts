import { IsString, IsNotEmpty, MinLength, MaxLength, IsOptional, IsObject } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ConnectIntegrationDto {
  @ApiProperty({ example: 'GOOGLE_BUSINESS_PROFILE' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  provider: string;

  @ApiProperty({ example: 'My GBP Account' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiProperty({ type: 'object', required: false, description: 'Optional customer-supplied credentials. Omit to let the platform use its own keys / connect on your behalf.' })
  @IsOptional()
  @IsObject()
  credentials?: Record<string, any>;

  @ApiProperty({ type: 'object', required: false })
  @IsOptional()
  @IsObject()
  config?: Record<string, any>;
}

export class UpdateIntegrationDto {
  @ApiProperty({ example: 'Updated Name', required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @ApiProperty({ type: 'object', required: false })
  @IsOptional()
  @IsObject()
  config?: Record<string, any>;
}

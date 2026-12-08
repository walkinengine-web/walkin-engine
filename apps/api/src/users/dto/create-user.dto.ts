import { IsEmail, IsNotEmpty, MinLength, MaxLength, IsOptional, IsString, IsArray } from 'class-validator';
import { ApiProperty, PartialType } from '@nestjs/swagger';
import { CreateTenantDto } from '../../tenants/dto/create-tenant.dto';

export class CreateUserDto {
  @ApiProperty({ example: 'john@example.com' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'SecurePass123' })
  @IsNotEmpty()
  @MinLength(8)
  @MaxLength(100)
  password: string;

  @ApiProperty({ example: 'John' })
  @IsNotEmpty()
  @MaxLength(50)
  firstName: string;

  @ApiProperty({ example: 'Doe' })
  @IsNotEmpty()
  @MaxLength(50)
  lastName: string;

  @ApiProperty({ example: 'MEMBER', required: false })
  @IsOptional()
  @IsString()
  role?: string;

  @ApiProperty({ example: 'tenant_123', required: false })
  @IsOptional()
  @IsString()
  tenantId?: string;
}

export class UpdateUserDto extends PartialType(CreateUserDto) {
  @ApiProperty({ example: 'ACTIVE', required: false })
  @IsOptional()
  @IsString()
  status?: string;
}

export class InviteUserDto {
  @ApiProperty({ example: 'john@example.com' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'John' })
  @IsNotEmpty()
  @MaxLength(50)
  firstName: string;

  @ApiProperty({ example: 'Doe' })
  @IsNotEmpty()
  @MaxLength(50)
  lastName: string;

  @ApiProperty({ example: 'MEMBER', required: false })
  @IsOptional()
  @IsString()
  role?: string;
}

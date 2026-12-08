import { IsEmail, IsNotEmpty, MinLength, MaxLength, IsOptional, IsIn } from 'class-validator';

export class RegisterDto {
  @IsEmail()
  @MaxLength(255)
  email: string;

  @IsNotEmpty()
  @MinLength(8)
  @MaxLength(100)
  password: string;

  @IsNotEmpty()
  @MaxLength(50)
  firstName: string;

  @IsNotEmpty()
  @MaxLength(50)
  lastName: string;

  // Public signups may only ever become tenant admins. SUPER_ADMIN creation
  // is an out-of-band, env-driven bootstrap (first-admin) only — accepting a
  // free-form role here was a privilege-escalation hole.
  @IsOptional()
  @IsIn(['TENANT_ADMIN'])
  role?: string;
}

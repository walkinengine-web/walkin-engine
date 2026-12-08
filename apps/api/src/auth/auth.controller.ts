import { Controller, Post, Body, UseGuards, Request, Get, BadRequestException, Query } from '@nestjs/common';
import { AuthService } from './auth.service';
import { EmailService } from './email.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { LocalAuthGuard } from '../common/guards/auth.guard';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { Public } from './decorators/public.decorator';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly emailService: EmailService,
  ) {}

  @Public()
  @Post('login')
  @ApiOperation({ summary: 'Login with email and password' })
  @ApiResponse({ status: 200, description: 'Login successful' })
  @ApiResponse({ status: 401, description: 'Invalid credentials' })
  async login(@Body() loginDto: LoginDto) {
    return this.authService.validateAndLogin(loginDto);
  }

  @Public()
  @Post('register')
  @ApiOperation({ summary: 'Register a new account' })
  @ApiResponse({ status: 201, description: 'Registration successful' })
  async register(@Body() registerDto: RegisterDto) {
    return this.authService.register(registerDto);
  }

  @Public()
  @Post('refresh')
  @ApiOperation({ summary: 'Refresh access token' })
  @ApiResponse({ status: 200, description: 'Token refreshed' })
  async refresh(@Body('refreshToken') refreshToken: string) {
    return this.authService.refreshToken(refreshToken);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Get current user' })
  async me(@Request() req: any) {
    return { user: req.user };
  }

  @Post('logout')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Logout' })
  async logout(@Request() req: any) {
    return this.authService.logout(req.user.id);
  }

  // ── Email verification + password reset (real, honest delivery) ───────
  // Links are signed JWTs; when SMTP is configured they are emailed,
  // otherwise they are returned/logged and the UI shows them (dev mode).

  @Public()
  @Post('email/verify-link')
  @ApiOperation({ summary: 'Send (or return, in dev) the email verification link' })
  async sendVerifyLink(@Body() body: { email: string }) {
    if (!body?.email) throw new BadRequestException('email is required');
    return this.emailService.sendVerificationLink(body.email);
  }

  @Public()
  @Post('email/verify')
  @ApiOperation({ summary: 'Verify the email with the signed token' })
  async verifyEmail(@Body() body: { token: string }) {
    if (!body?.token) throw new BadRequestException('token is required');
    return this.emailService.verifyEmail(body.token);
  }

  @Public()
  @Post('forgot-password')
  @ApiOperation({ summary: 'Send (or return, in dev) the password reset link' })
  async forgotPassword(@Body() body: { email: string }) {
    if (!body?.email) throw new BadRequestException('email is required');
    return this.emailService.sendPasswordReset(body.email);
  }

  @Public()
  @Post('reset-password')
  @ApiOperation({ summary: 'Reset the password with the signed token' })
  async resetPassword(@Body() body: { token: string; password: string }) {
    if (!body?.token) throw new BadRequestException('token is required');
    return this.emailService.resetPassword(body.token, body.password);
  }

  @Get('email/status')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Current user email verification state' })
  async emailStatus(@Request() req: any) {
    // The JWT payload carries the user id as `sub` (see auth.service sign()) —
    // `req.user.id` is undefined, which would make Prisma throw.
    return this.emailService.emailStatus(req.user.sub);
  }
}

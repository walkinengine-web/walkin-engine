import { Controller, Get, Post, Body, Query, Request, UseGuards, Res } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Response } from 'express';
import { GoogleOauthService } from './google-oauth.service';
import { Public } from '../auth/decorators/public.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

// Served under "api/auth/google" so the Google-registered redirect URI
// (http://localhost:3001/api/auth/google/callback) lines up with the actual route.
@ApiTags('Integrations')
@Controller('api/auth/google')
export class GoogleOauthController {
  constructor(private readonly googleOauth: GoogleOauthService) {}

  /**
   * Authed owner starts the flow. Returns the Google consent URL the browser
   * should navigate to. `returnTo` is an in-app path (e.g. /onboarding,
   * /integrations) to send the owner back to once connected.
   */
  @Post('connect')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Begin Google Business Profile OAuth (returns consent URL)' })
  @ApiResponse({ status: 200, description: 'Google consent URL' })
  beginConnect(@Request() req: any, @Body() body: { returnTo?: string; businessId?: string } = {}) {
    const { tenantId, id: userId } = req.user;
    // A specific business (from the caller, e.g. mid-onboarding) wins; otherwise
    // the tenant's active business from the request context.
    const businessId = body.businessId || req.business?.id || null;
    return this.googleOauth.beginConnect(tenantId, businessId, userId, body.returnTo);
  }

  /**
   * Google's redirect target. Exchanges the code, stores the GBP credentials,
   * and sends the browser back to the app. Public — Google calls it directly.
   */
  @Public()
  @Get('callback')
  @ApiOperation({ summary: 'Google OAuth callback' })
  @ApiResponse({ status: 302, description: 'Redirects back to the app' })
  async handleCallback(
    @Res() res: Response,
    @Query('code') code: string,
    @Query('state') state: string,
    @Query('error') error?: string,
  ) {
    let dest: string;
    if (error) {
      dest = await this.googleOauth.handleCallback(code, state, error);
    } else if (!code || !state) {
      dest = await this.googleOauth.handleCallback(code, state, 'missing_code');
    } else {
      dest = await this.googleOauth.handleCallback(code, state);
    }
    res.redirect(dest);
  }
}

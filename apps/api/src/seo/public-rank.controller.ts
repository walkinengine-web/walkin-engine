import { Body, Controller, Get, Post, Req, Res, UseGuards, UsePipes, ValidationPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { Public } from '../auth/decorators/public.decorator';
import { PublicRankCheckerService } from './rank/public-rank-checker.service';

/**
 * Public, pre-signup "Check my Google local rank".
 *
 * No auth, no tenant, no database writes — the visitor gets a live local-rank
 * observation (or an honest "unavailable / needs details / provider error") in
 * exchange for a Google Maps place link + a search term. It is a lead-gen
 * funnel into onboarding, so it is throttled far tighter than the global 60/min
 * to keep the underlying provider spend bounded.
 */
@ApiTags('Public SEO')
@Controller('public/rank')
export class PublicRankController {
  constructor(private readonly checker: PublicRankCheckerService) {}

  @Post('check')
  @Public()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { ttl: 60_000, limit: 3 } }) // 3 checks / minute / IP
  @ApiOperation({ summary: 'Check a place’s Google local rank for a search term (public, no account)' })
  @ApiResponse({ status: 200, description: 'Honest observation — a real position, or a named unavailable/needs-details status. Never a fabricated rank.' })
  @UsePipes(new ValidationPipe({ transform: true, forbidNonWhitelisted: false }))
  check(@Body() body: { url?: string; name?: string; term?: string; depth?: number; area?: string }, _req: any, _res: any) {
    return this.checker.check({
      url: body?.url,
      name: body?.name,
      term: body?.term,
      depth: typeof body?.depth === 'number' ? body.depth : undefined,
      // Optional city/area label — centres the places check without
      // requiring a Maps link ("salon in Andheri" style).
      area: typeof body?.area === 'string' ? body.area : undefined,
    });
  }

  @Get('provider-status')
  @Public()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  @ApiOperation({ summary: 'Whether a live rank source can answer public checks right now (honest)' })
  status() {
    return this.checker.providerStatus();
  }
}

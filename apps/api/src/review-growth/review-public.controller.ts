import {
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response, Request } from 'express';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { Public } from '../auth/decorators/public.decorator';
import { ReviewPublicService } from './review-public.service';
import { PrismaService } from '../database/prisma.service';

/**
 * Public, pre-auth customer surface for review QR campaigns (spec Phase 4/5/15).
 * Mirrors the `public/rank` model: `@Public()` skips the global JWT guard,
 * and a route-level `Throttle` overrides the global 60/min — scan is a lead
 * capture (keep it cheap), polish is metered (tighter).
 *
 * No tenant, no secrets, no raw IPs. An unknown code is a plain 404 (no
 * enumeration oracle).
 */
@ApiTags('Review Growth (Public)')
@Controller('public/r')
export class ReviewPublicController {
  constructor(
    private readonly service: ReviewPublicService,
    private readonly prisma: PrismaService,
  ) {}

  @Get(':code')
  @Public()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  @ApiOperation({ summary: 'QR scan redirect → the web customer page. Records a SCAN event.' })
  async scan(@Param('code') code: string, @Req() req: Request, @Res() res: Response, @Query('src') src?: string) {
    const campaign = await this.prisma.client.reviewCampaign.findUnique({ where: { code } });
    if (!campaign || campaign.status !== 'ACTIVE') {
      res.status(404).json({ status: 'NOT_FOUND', note: 'This review link is not active. Please check the QR code.' });
      return;
    }
    await this.service.record(campaign, 'SCAN', { ip: req.ip, source: src });
    const appUrl = (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
    const qs = src ? `?src=${encodeURIComponent(src)}` : '';
    res.redirect(302, `${appUrl}/r/${code}${qs}`);
  }

  @Get(':code/meta')
  @Public()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  @ApiOperation({ summary: 'Public-safe campaign payload for the customer page (records a LANDING event)' })
  async meta(@Param('code') code: string, @Req() req: Request, @Query('device') device?: string, @Query('src') src?: string) {
    const m = await this.service.meta(code, req.ip, device, src);
    if (!m) throw new NotFoundException('This review link is not active.');
    return m;
  }

  @Post(':code/event')
  @Public()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  @ApiOperation({ summary: 'Record a customer-page action (GOOGLE_CLICK / COPY). Anonymous.' })
  async event(@Param('code') code: string, @Req() req: Request, @Body() body: { type?: 'GOOGLE_CLICK' | 'COPY'; device?: string; src?: string }) {
    const campaign = await this.prisma.client.reviewCampaign.findUnique({ where: { code } });
    if (!campaign) return { ok: false };
    const type = body?.type === 'COPY' ? 'COPY' : 'GOOGLE_CLICK';
    await this.service.record(campaign, type, { ip: req.ip, deviceType: body?.device, source: body?.src });
    return { ok: true };
  }

  @Post(':code/polish')
  @Public()
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { ttl: 60_000, limit: 3 } })
  @ApiOperation({ summary: 'Optional AI review polish (grammar/clarity/translation only; never invents, never flips sentiment). Metered + tenant quota-gated.' })
  async polish(@Param('code') code: string, @Req() req: Request, @Body() body: { text: string; targetLanguage?: string; tone?: string }) {
    return this.service.polish(code, { ...body, ip: req.ip });
  }
}

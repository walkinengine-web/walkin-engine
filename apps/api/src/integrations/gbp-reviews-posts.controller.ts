import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { UserRole } from '@walkin/shared';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { GbpReviewsPostsService } from './gbp-reviews-posts.service';

/**
 * GBP Reviews & Posts API.
 *
 * Reads are admin-gated. Writes follow a strict two-step gate:
 *   1. request/approve — a human creates a draft and explicitly approves it
 *   2. publish — only an APPROVED item can be sent to Google
 * Nothing here publishes without that prior approval, so an agent can never
 * silently write to a customer's Google Business Profile.
 */
@Controller('gbp-reviews-posts')
@UseGuards(JwtAuthGuard, RolesGuard)
export class GbpReviewsPostsController {
  constructor(private readonly service: GbpReviewsPostsService) {}

  private businessId(req: any, explicit?: string): string {
    const id = explicit || req.business?.id;
    if (!id) throw new Error('Business not identified');
    return id;
  }

  @Get(':businessId/reviews')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  async reviews(@Req() req: any, @Param('businessId') businessId: string, @Query('pageSize') pageSize?: string) {
    const id = this.businessId(req, businessId);
    return this.service.listReviews(req.tenantId, id, { pageSize: pageSize ? Number(pageSize) : undefined });
  }

  @Post(':businessId/reviews/sync')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  async syncReviews(@Req() req: any, @Param('businessId') businessId: string) {
    const id = this.businessId(req, businessId);
    return this.service.syncReviews(req.tenantId, id);
  }

  /** Read-back for the post write path: confirm on Google what actually published. */
  @Get(':businessId/posts')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  async posts(@Req() req: any, @Param('businessId') businessId: string, @Query('pageSize') pageSize?: string) {
    const id = this.businessId(req, businessId);
    return this.service.listPosts(req.tenantId, id, { pageSize: pageSize ? Number(pageSize) : undefined });
  }

  // ── review reply: draft → approve → publish ──────────────────────────
  @Post(':businessId/reviews/:reviewId/reply')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  async requestReply(@Req() req: any, @Param('businessId') businessId: string, @Param('reviewId') reviewId: string, @Body() body: { replyText: string }) {
    const id = this.businessId(req, businessId);
    return this.service.requestReviewReply(req.tenantId, id, reviewId, body?.replyText);
  }

  @Post(':businessId/reviews/:reviewId/reply/approve')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  async approveReply(@Req() req: any, @Param('businessId') businessId: string, @Param('reviewId') reviewId: string) {
    const id = this.businessId(req, businessId);
    return this.service.approveReviewReply(reviewId, req.tenantId, id, req.user?.id as string);
  }

  @Post(':businessId/reviews/:reviewId/reply/publish')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  async publishReply(@Req() req: any, @Param('businessId') businessId: string, @Param('reviewId') reviewId: string) {
    const id = this.businessId(req, businessId);
    return this.service.publishReviewReply(req.tenantId, id, reviewId);
  }

  // ── post: draft → approve → publish ─────────────────────────────────
  @Post(':businessId/posts')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  async createPost(@Req() req: any, @Param('businessId') businessId: string, @Body() body: { content: string; topic?: string }) {
    const id = this.businessId(req, businessId);
    return this.service.createPostDraft(req.tenantId, id, body?.content, body?.topic);
  }

  @Post(':businessId/posts/:postId/approve')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  async approvePost(@Req() req: any, @Param('businessId') businessId: string, @Param('postId') postId: string) {
    const id = this.businessId(req, businessId);
    return this.service.approvePost(postId, req.tenantId, req.user?.id as string);
  }

  @Post(':businessId/posts/:postId/publish')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  async publishPost(@Req() req: any, @Param('businessId') businessId: string, @Param('postId') postId: string) {
    const id = this.businessId(req, businessId);
    return this.service.publishPost(req.tenantId, id, postId);
  }
}

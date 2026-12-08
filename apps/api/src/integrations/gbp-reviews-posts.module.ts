import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { GbpReviewsPostsService } from './gbp-reviews-posts.service';

/**
 * Own module for the GBP reviews/posts service so plan-gated consumers (the
 * autopilot cycle) can inject it WITHOUT importing IntegrationsModule — that
 * module imports AutopilotModule, so a direct Autopilot→Integrations edge
 * would be a cycle. This module only needs DatabaseModule (+ the global
 * CredentialCipher/Config), so it stays leaf-level.
 */
@Module({
  imports: [DatabaseModule],
  providers: [GbpReviewsPostsService],
  exports: [GbpReviewsPostsService],
})
export class GbpReviewsPostsModule {}

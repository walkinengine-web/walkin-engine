import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AutopilotModule } from '../autopilot/autopilot.module';
import { GbpReportModule } from '../gbpreport/gbp-report.module';
import { IntegrationsController } from './integrations.controller';
import { IntegrationsService } from './integrations.service';
import { GoogleOauthController } from './google-oauth.controller';
import { GoogleOauthService } from './google-oauth.service';
import { GoogleBusinessLiveService } from './google-business-live.service';
import { GbpReviewsPostsModule } from './gbp-reviews-posts.module';
import { GbpReviewsPostsController } from './gbp-reviews-posts.controller';
import { GoogleBusinessProfileProvider } from './providers/google-business-profile.provider';
import { OpenAIProvider } from './providers/openai.provider';
import { DeepSeekProvider } from './providers/deepseek.provider';
import { OmniRouteProvider } from './providers/omni-route.provider';
import { WhatsAppProvider } from './providers/whatsapp.provider';

@Module({
  imports: [DatabaseModule, AutopilotModule, GbpReportModule, GbpReviewsPostsModule],
  controllers: [IntegrationsController, GoogleOauthController, GbpReviewsPostsController],
  providers: [
    IntegrationsService,
    GoogleOauthService,
    GoogleBusinessLiveService,
    GoogleBusinessProfileProvider,
    OpenAIProvider,
    DeepSeekProvider,
    OmniRouteProvider,
    WhatsAppProvider,
  ],
  // GbpReviewsPostsModule re-export makes its GbpReviewsPostsService available
  // to every module that imports IntegrationsModule.
  exports: [IntegrationsService, GbpReviewsPostsModule],
})
export class IntegrationsModule {}

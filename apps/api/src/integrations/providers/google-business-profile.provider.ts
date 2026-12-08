import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';

export interface GoogleBusinessProfileConfig {
  accessToken: string;
  locationId: string;
  accountId: string;
}

@Injectable()
export class GoogleBusinessProfileProvider {
  private readonly logger = new Logger(GoogleBusinessProfileProvider.name);
  // The legacy mybusiness.googleapis.com/v4 host is retired — it now returns a
  // Google "robot 404" HTML page on every path. The v1 API family splits across
  // two live hosts (verified registered for this project):
  private readonly accountMgmtBase = 'https://mybusinessaccountmanagement.googleapis.com/v1';
  private readonly solutionsBase = 'https://mybusinesssolutions.googleapis.com/v1';
  private readonly apiKey: string;

  constructor(private readonly configService: ConfigService) {
    this.apiKey = this.configService.get('GOOGLE_API_KEY', '');
  }

  private auth(accessToken: string) {
    return { headers: { Authorization: `Bearer ${accessToken}` } };
  }

  /** Surface the real HTTP status + likely cause instead of a flat "Failed". */
  private describeError(error: any): string {
    const status = error.response?.status;
    if (status === 403) {
      return 'Google Business API rejected the scope (403) — the business.manage scope was not granted at connect time.';
    }
    if (status === 404) {
      return 'This Google Business API is not enabled for the project yet (404). Enable it in Google Cloud under APIs & Services, then reconnect.';
    }
    return error.message;
  }

  async getReviews(config: GoogleBusinessProfileConfig, pageToken?: string) {
    try {
      const url = `${this.solutionsBase}/accounts/${config.accountId}/locations/${config.locationId}/reviews`;
      const params: Record<string, any> = {
        readMask: 'reviewId,creationTime,rating,summary,reply',
      };
      if (pageToken) params.pageToken = pageToken;
      const response = await axios.get(url, { ...this.auth(config.accessToken), params });

      return {
        success: true,
        data: response.data.reviews || [],
        nextPageToken: response.data.nextPageToken,
      };
    } catch (error: any) {
      this.logger.error(`Failed to fetch reviews: ${error.message}`);
      throw new BadRequestException(this.describeError(error));
    }
  }

  async replyToReview(config: GoogleBusinessProfileConfig, reviewId: string, replyText: string) {
    try {
      const url = `${this.solutionsBase}/accounts/${config.accountId}/locations/${config.locationId}/reviews/${reviewId}/reply`;
      const response = await axios.post(
        url,
        { reviewReply: { comment: replyText } },
        this.auth(config.accessToken),
      );

      return { success: true, data: response.data };
    } catch (error: any) {
      this.logger.error(`Failed to reply to review: ${error.message}`);
      throw new BadRequestException(this.describeError(error));
    }
  }

  async getBusinessInfo(config: GoogleBusinessProfileConfig) {
    try {
      const url = `${this.accountMgmtBase}/accounts/${config.accountId}/locations/${config.locationId}`;
      const response = await axios.get(url, {
        ...this.auth(config.accessToken),
        params: { readMask: 'title,name,phoneNumber,websiteUri,areaServed,address' },
      });

      return { success: true, data: response.data };
    } catch (error: any) {
      this.logger.error(`Failed to fetch business info: ${error.message}`);
      throw new BadRequestException(this.describeError(error));
    }
  }

  async updateBusinessInfo(config: GoogleBusinessProfileConfig, updates: any) {
    try {
      const url = `${this.accountMgmtBase}/accounts/${config.accountId}/locations/${config.locationId}`;
      const response = await axios.put(
        url,
        updates,
        { ...this.auth(config.accessToken), params: { updateMask: Object.keys(updates).join(',') } },
      );

      return { success: true, data: response.data };
    } catch (error: any) {
      this.logger.error(`Failed to update business info: ${error.message}`);
      throw new BadRequestException(this.describeError(error));
    }
  }

  async validateConnection(accessToken: string) {
    try {
      const url = `${this.accountMgmtBase}/accounts`;
      const response = await axios.get(url, this.auth(accessToken));

      return { valid: true, accounts: response.data.accounts };
    } catch (error: any) {
      return { valid: false, error: this.describeError(error) };
    }
  }
}

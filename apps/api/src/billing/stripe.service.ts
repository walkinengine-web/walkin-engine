import { Injectable, Logger } from '@nestjs/common';

@Injectable()
export class StripeService {
  private readonly logger = new Logger(StripeService.name);
  private readonly apiKey: string;

  constructor() {
    this.apiKey = process.env.STRIPE_SECRET_KEY || '';
  }

  async createCustomer(email: string, name: string) {
    if (!this.apiKey) return { id: 'demo_customer' };
    this.logger.log(`Creating Stripe customer for ${email}`);
    return { id: 'demo_customer', email };
  }

  async createSubscription(customerId: string, priceId: string) {
    if (!this.apiKey) return { id: 'demo_subscription', status: 'active' };
    this.logger.log(`Creating subscription for customer ${customerId}`);
    return { id: 'demo_subscription', status: 'active' };
  }
}

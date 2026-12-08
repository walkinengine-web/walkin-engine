import { Injectable, Logger, BadRequestException, InternalServerErrorException } from '@nestjs/common';
import Razorpay from 'razorpay';

@Injectable()
export class RazorpayService {
  private readonly logger = new Logger(RazorpayService.name);
  private readonly client: Razorpay;

  constructor() {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    if (!keyId || !keySecret) {
      this.logger.warn('Razorpay credentials not configured. Running in demo mode.');
      this.client = null;
    } else {
      this.client = new Razorpay({ key_id: keyId, key_secret: keySecret });
    }
  }

  private isDemo(): boolean {
    return !this.client;
  }

  async createOrder(amount: number, currency: string, receipt?: string, notes?: Record<string, string>) {
    const amountInPaise = Math.round(amount * 100);
    const options: any = {
      amount: amountInPaise,
      currency: currency || 'INR',
      payment_capture: 1,
    };
    if (receipt) options.receipt = receipt;
    if (notes) options.notes = notes;

    if (this.isDemo()) {
      return {
        id: `order_demo_${Date.now()}`,
        entity: 'order',
        amount: amountInPaise,
        amount_paid: 0,
        amount_due: amountInPaise,
        currency,
        receipt: receipt || `receipt_${Date.now()}`,
        status: 'created',
        created_at: Math.floor(Date.now() / 1000),
      };
    }

    try {
      const order = await this.client.orders.create(options);
      return order;
    } catch (error: any) {
      this.logger.error(`Razorpay order creation failed: ${error.message}`, error.stack);
      throw new InternalServerErrorException('Failed to create payment order');
    }
  }

  /** Notes of a server-created order (trusted: tenantId/planId set by us, not the browser). */
  async fetchOrderNotes(orderId?: string): Promise<Record<string, string> | null> {
    if (this.isDemo() || !orderId) return null;
    try {
      const order: any = await this.client.orders.fetch(orderId);
      return (order?.notes as Record<string, string>) || null;
    } catch (error: any) {
      this.logger.warn(`Razorpay order fetch failed for ${orderId}: ${error.message}`);
      return null;
    }
  }

  async verifyPayment(paymentId: string, signature: string, orderId: string) {
    if (this.isDemo()) {
      return { valid: true, paymentId, orderId };
    }

    try {
      const crypto = await import('node:crypto');
      const body = `${orderId}|${paymentId}`;
      const expectedSignature = crypto
        .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
        .update(body)
        .digest('hex');

      if (expectedSignature === signature) {
        const payment = await this.client.payments.fetch(paymentId);
        return { valid: true, payment };
      }
      return { valid: false, reason: 'Invalid signature' };
    } catch (error: any) {
      this.logger.error(`Payment verification failed: ${error.message}`, error.stack);
      return { valid: false, reason: error.message };
    }
  }

  async getPayment(paymentId: string) {
    if (this.isDemo()) {
      return {
        id: paymentId,
        entity: 'payment',
        amount: 0,
        currency: 'INR',
        status: 'captured',
        method: 'demo',
        created_at: Math.floor(Date.now() / 1000),
      };
    }

    try {
      return await this.client.payments.fetch(paymentId);
    } catch (error: any) {
      this.logger.error(`Failed to fetch payment: ${error.message}`, error.stack);
      throw new InternalServerErrorException('Failed to fetch payment details');
    }
  }

  async refundPayment(paymentId: string, amount?: number) {
    if (this.isDemo()) {
      return {
        id: `rfnd_demo_${Date.now()}`,
        entity: 'refund',
        amount: amount || 0,
        currency: 'INR',
        payment_id: paymentId,
        status: 'processed',
        created_at: Math.floor(Date.now() / 1000),
      };
    }

    try {
      const options: any = {};
      if (amount) options.amount = Math.round(amount * 100);
      return await this.client.payments.refund(paymentId, options);
    } catch (error: any) {
      this.logger.error(`Refund failed: ${error.message}`, error.stack);
      throw new InternalServerErrorException('Failed to process refund');
    }
  }

  async verifyWebhookSignature(body: string, signature: string) {
    // Demo mode may never stand in for real signature verification in
    // production: an unverified webhook can activate a paid subscription.
    if (this.isDemo()) {
      if (process.env.NODE_ENV === 'production') {
        this.logger.warn('Webhook signature check rejected — Razorpay not configured');
        return { valid: false };
      }
      return { valid: true };
    }

    try {
      const crypto = await import('node:crypto');
      const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
      const expectedSignature = crypto
        .createHmac('sha256', webhookSecret)
        .update(body)
        .digest('hex');

      if (expectedSignature === signature) {
        return { valid: true };
      }
      return { valid: false };
    } catch (error: any) {
      this.logger.error(`Webhook verification failed: ${error.message}`, error.stack);
      return { valid: false };
    }
  }

  getKeyId(): string {
    return process.env.RAZORPAY_KEY_ID || 'rzp_test_demo_key';
  }
}

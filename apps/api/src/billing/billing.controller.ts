import { Controller, Get, Post, Put, Body, UseGuards, Request, Logger, BadRequestException } from '@nestjs/common';
import crypto from 'node:crypto';
import { ApiTags, ApiOperation, ApiResponse, ApiBody } from '@nestjs/swagger';
import { BillingService } from './billing.service';
import { RazorpayService } from './razorpay.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole, PLANS } from '@walkin/shared';

@ApiTags('Billing')
@Controller('billing')
@UseGuards(JwtAuthGuard, RolesGuard)
export class BillingController {
  private readonly logger = new Logger(BillingController.name);

  constructor(
    private readonly billingService: BillingService,
    private readonly razorpayService: RazorpayService,
  ) {}

  @Get('subscription')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Get current subscription' })
  @ApiResponse({ status: 200, description: 'Subscription retrieved successfully' })
  getSubscription(@Request() req: any) {
    return this.billingService.getSubscription(req.tenantId);
  }

  @Post('subscription')
  // Staff-only: a tenant must not grant itself a paid plan without paying.
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Create subscription' })
  @ApiResponse({ status: 201, description: 'Subscription created successfully' })
  createSubscription(@Request() req: any, @Body() data: { planId: string; billingCycle: string }) {
    return this.billingService.createSubscription(req.tenantId, data);
  }

  @Put('subscription')
  // Staff-only: a tenant must not grant itself a paid plan without paying.
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Update subscription plan' })
  @ApiResponse({ status: 200, description: 'Subscription updated successfully' })
  updateSubscription(@Request() req: any, @Body() data: { planId: string; billingCycle?: string }) {
    return this.billingService.updateSubscription(req.tenantId, data);
  }

  @Post('subscription/cancel')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Cancel subscription' })
  @ApiResponse({ status: 200, description: 'Subscription cancelled successfully' })
  cancelSubscription(@Request() req: any) {
    return this.billingService.cancelSubscription(req.tenantId);
  }

  @Get('usage')
  @ApiOperation({ summary: 'Get usage records' })
  @ApiResponse({ status: 200, description: 'Usage records retrieved successfully' })
  getUsage(@Request() req: any) {
    return this.billingService.getUsage(req.tenantId);
  }

  @Get('invoices')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Get billing invoices / payment events' })
  @ApiResponse({ status: 200, description: 'Invoices retrieved' })
  getInvoices(@Request() req: any) {
    return this.billingService.getInvoices(req.tenantId);
  }

  @Post('razorpay/order')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Create Razorpay payment order' })
  @ApiBody({ schema: { type: 'object', properties: { planId: { type: 'string' }, term: { type: 'string' }, currency: { type: 'string' }, receipt: { type: 'string' } } } })
  @ApiResponse({ status: 201, description: 'Payment order created' })
  async createOrder(@Request() req: any, @Body() data: { planId: string; term?: string; currency?: string; receipt?: string }) {
    const plan = PLANS[data?.planId as keyof typeof PLANS];
    if (!plan || plan.priceMonthly <= 0) throw new BadRequestException('A billable planId is required (STARTER, GROWTH, SCALE)');
    // Term pricing (grexa-style): the server picks the billable term; the
    // client may name one, otherwise the plan's default (first) term applies.
    const terms: Array<{ cycle: string; months: number; price: number }> = (plan as any).terms || [];
    const term = terms.find((t) => t.cycle === data?.term) ?? terms[0];
    if (!term) throw new BadRequestException('No billable term is defined for this plan');
    // The server sets the price and tags the order with the tenant + plan + term the webhook will apply.
    const order = await this.razorpayService.createOrder(term.price, data.currency || 'INR', data.receipt, {
      tenantId: req.tenantId,
      planId: plan.id,
      term: term.cycle,
      months: String(term.months),
    });
    return { success: true, data: order, term };
  }

  @Post('razorpay/verify')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Verify Razorpay payment signature' })
  @ApiBody({ schema: { type: 'object', properties: { paymentId: { type: 'string' }, signature: { type: 'string' }, orderId: { type: 'string' } } } })
  @ApiResponse({ status: 200, description: 'Payment verification result' })
  async verifyPayment(@Body() data: { paymentId: string; signature: string; orderId: string }) {
    const result = await this.razorpayService.verifyPayment(data.paymentId, data.signature, data.orderId);
    return { success: true, data: result };
  }

  @Post('razorpay/refund')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Refund a Razorpay payment' })
  @ApiBody({ schema: { type: 'object', properties: { paymentId: { type: 'string' }, amount: { type: 'number' } } } })
  @ApiResponse({ status: 200, description: 'Refund processed' })
  async refund(@Body() data: { paymentId: string; amount?: number }) {
    const refund = await this.razorpayService.refundPayment(data.paymentId, data.amount);
    return { success: true, data: refund };
  }

  @Get('razorpay/key')
  @ApiOperation({ summary: 'Get Razorpay public key ID' })
  @ApiResponse({ status: 200, description: 'Key ID for frontend' })
  getKey() {
    return { success: true, data: { keyId: this.razorpayService.getKeyId() } };
  }

  @Post('razorpay/webhook')
  @Public()
  @ApiOperation({ summary: 'Razorpay webhook endpoint (no auth required — signature-verified)' })
  @ApiResponse({ status: 200, description: 'Webhook received' })
  async handleWebhook(@Request() req: any) {
    const signature = req.headers['x-razorpay-signature'] as string;
    // req.rawBody is the true raw request buffer (rawBody:true). Verify against
    // the exact bytes the sender signed — never a re-serialization of req.body.
    const rawBody: string = req.rawBody
      ? req.rawBody.toString('utf8')
      : JSON.stringify(req.body ?? {});

    const verification = await this.razorpayService.verifyWebhookSignature(rawBody, signature);

    if (!verification.valid) {
      return { status: 'invalid' };
    }

    // P0.4 — audit hash of the exact raw bytes that were signature-verified.
    const rawHash = this.sha256Hex(rawBody);

    // B7 — every verified Razorpay event is handled here (signature was
    // checked above). Tenant must always resolve to a REAL tenant.
    const event = req.body.payload?.payment?.entity;
    const eventType = String(req.body.event || 'unknown');
    // Event key: prefer Razorpay's own event id; fall back to a synthetic
    // "payment:<id>:<type>" key so a replay still dedups on the payment.
    const eventKey =
      req.body.event_id && req.body.event_id !== eventType
        ? String(req.body.event_id)
        : `payment:${event?.id ?? 'unknown'}:${eventType}`;

    // Prefer the notes of our own server-created order (trusted) over the
    // checkout notes on the payment (browser-supplied).
    const notes = (await this.razorpayService.fetchOrderNotes(event?.order_id)) || event?.notes || {};
    const resolveTenant = (): string | null => {
      const t = String(notes?.tenantId || '');
      if (!t || t === 'unknown') return null;
      return t;
    };
    const tenantId = resolveTenant();
    const ledger = {
      eventKey,
      eventType,
      tenantId: tenantId ?? null,
      paymentId: event?.id ?? null,
      orderId: event?.order_id ?? null,
      rawHash,
    };

    switch (eventType) {
      case 'payment.captured': {
        if (!tenantId) {
          this.logger.warn(`payment.captured with unresolvable tenant — skipping (payment ${event?.id})`);
          await this.billingService.recordWebhookEvent({ ...ledger, status: 'IGNORED' as any });
          break;
        }
        // P0.4 — record the event once; side effects run only on first delivery.
        const rec = await this.billingService.recordWebhookEvent(ledger);
        if (!rec.first) {
          this.logger.log(`payment.captured ${eventKey} is a retry/replay — skipping (idempotent no-op)`);
          break;
        }
        await this.billingService.onPaymentCaptured(tenantId, event, notes?.planId, notes as Record<string, string>);
        break;
      }
      case 'payment.failed': {
        if (!tenantId) break;
        const rec = await this.billingService.recordWebhookEvent(ledger);
        if (!rec.first) break;
        await this.billingService.onPaymentFailed(tenantId, event);
        break;
      }
      case 'refund.processed': {
        if (tenantId && event) {
          const rec = await this.billingService.recordWebhookEvent(ledger);
          if (rec.first) {
            await this.billingService.recordInvoice(tenantId, 'REFUND', event.amount_paid || 0, event);
          }
        }
        break;
      }
      default:
        this.logger.debug(`Unhandled razorpay event type: ${eventType}`);
    }

    return { status: 'ok' };
  }

  private sha256Hex(s: string): string {
    return crypto.createHash('sha256').update(s).digest('hex');
  }
}

import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { DatabaseModule } from '../database/database.module';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { RazorpayService } from './razorpay.service';
import { BillingRenewalScheduler } from './billing-renewal.scheduler';

@Module({
  imports: [DatabaseModule, ScheduleModule.forRoot()],
  controllers: [BillingController],
  providers: [BillingService, RazorpayService, BillingRenewalScheduler],
  exports: [BillingService, RazorpayService],
})
export class BillingModule {}

import { Global, Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuditService } from './audit.service';
import { AuditController } from './audit.controller';

// Guards (JwtAuthGuard, RolesGuard, TenantGuard, ThrottlerGuard) are registered
// globally in main.ts, so this module needs no guard module import.

/**
 * P1.10 — global so the executor, tools, billing, integrations and admin
 * modules can write to the unified, tenant-scoped, redacted audit trail
 * without each re-importing it. The controller also exposes the tenant-scoped
 * read endpoint.
 */
@Global()
@Module({
  imports: [DatabaseModule],
  controllers: [AuditController],
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}

import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { SuperAdminBootstrapService } from './super-admin-bootstrap.service';

/**
 * Boot-time services that run before the API serves traffic. Currently the
 * first-super-admin bootstrap (env-driven, idempotent). Imports DatabaseModule
 * so PrismaService is resolvable.
 */
@Module({
  imports: [DatabaseModule],
  providers: [SuperAdminBootstrapService],
})
export class BootstrapModule {}

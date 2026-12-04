/**
 * KYC module (user submissions + admin review queue).
 *
 * Registered in AppModule; root wiring stays owned by the app module.
 */

import { Module } from '@nestjs/common';

import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { StorageModule } from '../storage/storage.module';

import { AdminKycController } from './admin-kyc.controller';
import { KycAdminService } from './kyc-admin.service';
import { KycController } from './kyc.controller';
import { KycService } from './kyc.service';

@Module({
  // AuthModule provides JwtModule for JwtAuthGuard and the shared-store
  // RateLimitService used to bound upload-grant minting; StorageModule
  // (global, explicit for clarity) provides the private STORAGE_PORT.
  imports: [AuthModule, AuditModule, NotificationsModule, StorageModule],
  controllers: [KycController, AdminKycController],
  providers: [KycService, KycAdminService],
  exports: [KycService, KycAdminService],
})
export class KycModule {}

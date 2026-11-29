import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';

import { AdminAuthController, AdminMeController } from './admin-auth.controller';
import { AdminAuthService } from './admin-auth.service';
import { AdminWebAuthController } from './admin-web-auth.controller';

@Module({
  imports: [AuthModule],
  controllers: [AdminAuthController, AdminMeController, AdminWebAuthController],
  providers: [AdminAuthService],
  exports: [AdminAuthService],
})
export class AdminAuthModule {}
